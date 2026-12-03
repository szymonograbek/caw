import { SessionOwner } from "@gloaming/caw-plugin-sdk/conversation";
import type { CawEvent } from "@gloaming/caw-plugin-sdk/events";
import { HarnessEvent } from "@gloaming/caw-plugin-sdk/harness";
import type { AgentId, SessionId } from "@gloaming/caw-plugin-sdk/ids";
import { Caw } from "@gloaming/caw-plugin-sdk/plugin";
import { Context, Effect, Equal, Layer, Match, PubSub, Ref, Stream } from "effect";
import type { PageId, PresentAgent } from "./page.ts";
import { WorkspaceEvent } from "./page.ts";
import type { Claim } from "./presence-claims.ts";
import { pagesTouched, presentOn, withClaim, withoutClaim } from "./presence-claims.ts";
import { PageStore } from "./page-store.ts";

type Claims = ReadonlyMap<PageId, ReadonlyArray<Claim>>;

const sessionKey = (sessionId: SessionId) => `session:${sessionId}`;

/**
 * Which Agents are on each Page right now, in the order they arrived. An
 * Agent is present while a Turn Caw started about the Page runs (`during`),
 * and while a Turn of any of its Sessions runs once that Turn's tools
 * touched the Page (see `pagesTouched`). Sessions that opened before the
 * Plugin started are not seen.
 */
export class PagePresence extends Context.Service<
  PagePresence,
  {
    readonly of: (id: PageId) => Effect.Effect<ReadonlyArray<PresentAgent>>;
    /** Runs `turn` with the Agent present on the Page until it ends. */
    readonly during: (
      id: PageId,
      agent: { readonly id: AgentId; readonly name: string },
    ) => <A, E, R>(turn: Effect.Effect<A, E, R>) => Effect.Effect<A, E, R>;
    /** `ChangedPresence` whenever a Page's list of present Agents changes. */
    readonly changes: Stream.Stream<WorkspaceEvent>;
  }
>()("@caw/plugin-web/PagePresence") {
  static readonly layer = Layer.effect(
    PagePresence,
    Effect.gen(function* () {
      const caw = yield* Caw;
      const store = yield* PageStore;
      const claims = yield* Ref.make<Claims>(new Map());
      const sessions = yield* Ref.make<ReadonlyMap<SessionId, PresentAgent>>(new Map());
      const turns = yield* Ref.make(0);
      const feed = yield* PubSub.unbounded<WorkspaceEvent>();

      /** Changes the claims and announces each Page whose present Agents changed. */
      const change = (update: (all: Claims) => Claims) =>
        Effect.gen(function* () {
          const [before, after] = yield* Ref.modify(claims, (all) => {
            const next = update(all);

            return [[all, next] as const, next];
          });

          const pages = new Set([...before.keys(), ...after.keys()]);

          for (const pageId of pages) {
            const was = presentOn(before.get(pageId) ?? []);
            const is = presentOn(after.get(pageId) ?? []);

            if (!Equal.equals(was, is)) {
              yield* PubSub.publish(
                feed,
                WorkspaceEvent.cases.ChangedPresence.make({ pageId, present: is }),
              );
            }
          }
        });

      const claim = (pageId: PageId, held: Claim) =>
        change((all) => new Map(all).set(pageId, withClaim(all.get(pageId) ?? [], held)));

      /** Drops the key's claims on every Page; a Page nobody is on leaves the map. */
      const release = (key: string) =>
        change((all) => {
          const next = new Map<PageId, ReadonlyArray<Claim>>();

          for (const [pageId, held] of all) {
            const kept = withoutClaim(held, key);

            if (kept.length > 0) {
              next.set(pageId, kept);
            }
          }

          return next;
        });

      const during =
        (id: PageId, agent: { readonly id: AgentId; readonly name: string }) =>
        <A, E, R>(turn: Effect.Effect<A, E, R>) =>
          Effect.acquireUseRelease(
            Effect.map(
              Ref.getAndUpdate(turns, (n) => n + 1),
              (n) => `turn:${n}`,
            ),
            (key) =>
              Effect.andThen(
                claim(id, { key, agent: { agentId: agent.id, agentName: agent.name } }),
                turn,
              ),
            release,
          );

      /** The Agent of a Session that just opened. */
      const agentOf = (owner: SessionOwner) =>
        SessionOwner.match(owner, {
          Background: ({ agentId }) => Effect.succeed(agentId),
          Conversation: ({ conversationId }) =>
            Effect.map(caw.conversation(conversationId), (conversation) => conversation.agentId),
        }).pipe(Effect.flatMap(caw.agent));

      const forget = (sessionId: SessionId) =>
        Effect.andThen(
          Ref.update(sessions, (all) => {
            const next = new Map(all);

            next.delete(sessionId);

            return next;
          }),
          release(sessionKey(sessionId)),
        );

      const handle = (event: CawEvent) =>
        Match.value(event).pipe(
          Match.tag("SessionOpened", ({ session }) =>
            agentOf(session.owner).pipe(
              Effect.flatMap((agent) =>
                Ref.update(sessions, (all) =>
                  new Map(all).set(session.id, { agentId: agent.id, agentName: agent.name }),
                ),
              ),
              Effect.catchTags({
                ConversationNotFound: (error) =>
                  Effect.logWarning("A Session opened in an unknown Conversation", error),
                AgentNotFound: (error) =>
                  Effect.logWarning("A Session opened for an unknown Agent", error),
              }),
            ),
          ),
          Match.tag("HarnessEventReceived", ({ sessionId, event: harnessEvent }) =>
            Effect.gen(function* () {
              const agent = (yield* Ref.get(sessions)).get(sessionId);

              if (agent === undefined || !HarnessEvent.$is("ToolCall")(harnessEvent)) {
                return;
              }

              const pages = yield* store.paths;
              const key = sessionKey(sessionId);

              for (const pageId of pagesTouched(harnessEvent.input, pages)) {
                yield* claim(pageId, { key, agent });
              }
            }),
          ),
          Match.tag("TurnEnded", ({ sessionId }) => release(sessionKey(sessionId))),
          Match.tag("SessionClosed", ({ sessionId }) => forget(sessionId)),
          Match.tag("SessionLost", ({ sessionId }) => forget(sessionId)),
          Match.orElse(() => Effect.void),
        );

      yield* Effect.forkScoped(Stream.runForEach(caw.events, handle));

      return {
        of: (id: PageId) => Effect.map(Ref.get(claims), (all) => presentOn(all.get(id) ?? [])),
        during,
        changes: Stream.fromPubSub(feed),
      };
    }),
  );
}
