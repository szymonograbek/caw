import type { Agent } from "@gloaming/caw-plugin-sdk/agent";
import type { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import type { AgentNotFound } from "@gloaming/caw-plugin-sdk/plugin";
import { Caw } from "@gloaming/caw-plugin-sdk/plugin";
import { Context, Effect, Equal, FiberSet, Layer, Option, Ref } from "effect";
import { MainAgent } from "../main-agent.ts";
import { WebChat } from "../web-chat.ts";
import type { Replying } from "./comment-desk.ts";
import { answered, answererOf, asked, handedOver, workOf } from "./comment-desk.ts";
import { commentPrompt } from "./comment-prompt.ts";
import type { PageId } from "./page.ts";
import type { NewReply, NewThread, ThreadId, ThreadWork } from "./page-comment.ts";
import { CommentAuthor } from "./page-comment.ts";
import type { StoredThread, ThreadNotFound } from "./page-comments.ts";
import { PageComments } from "./page-comments.ts";
import { PageAgents } from "./page-agents.ts";
import { PagePresence } from "./page-presence.ts";
import { handleOf } from "./page-mentions.ts";
import { turnText } from "./page-turn.ts";
import type { PageNotFound } from "./page-store.ts";
import { PageStore } from "./page-store.ts";

const person = CommentAuthor.cases.Person.make({});

/**
 * The person's side of comment threads, and the Agents' answers. When the
 * person opens a thread or replies, the Agent it goes to (see `answererOf`,
 * the Main Agent when none) answers in a Background Turn, and its final reply
 * is posted as its comment. One Agent answers a thread at a time; the
 * person's replies meanwhile are answered after. Agents' own comments
 * (`caw page comment add`) start nothing.
 */
export class CommentReplies extends Context.Service<
  CommentReplies,
  {
    readonly workOf: (id: ThreadId) => Effect.Effect<ThreadWork>;
    readonly open: (pageId: PageId, thread: NewThread) => Effect.Effect<StoredThread, PageNotFound>;
    /** Adds the person's reply, which reopens a resolved thread. */
    readonly reply: (id: ThreadId, reply: NewReply) => Effect.Effect<StoredThread, ThreadNotFound>;
    /** Hands the thread to the Agent: it answers now, or instead of the Agent replying now. */
    readonly assign: (
      id: ThreadId,
      agentId: AgentId,
    ) => Effect.Effect<Agent, ThreadNotFound | AgentNotFound>;
  }
>()("@caw/plugin-web/CommentReplies") {
  static readonly layer = Layer.effect(
    CommentReplies,
    Effect.gen(function* () {
      const caw = yield* Caw;
      const comments = yield* PageComments;
      const store = yield* PageStore;
      const pageAgents = yield* PageAgents;
      const mainAgent = yield* MainAgent;
      const chat = yield* WebChat;
      const presence = yield* PagePresence;
      const desk = yield* Ref.make<ReadonlyMap<ThreadId, Replying>>(new Map());
      const jobs = yield* FiberSet.make<void>();

      /** Changes one thread's entry, and announces it when who is replying changed. */
      const update = <A>(
        thread: StoredThread,
        change: (entry: Option.Option<Replying>) => readonly [A, Option.Option<Replying>],
      ) =>
        Effect.gen(function* () {
          const [result, before, after] = yield* Ref.modify(desk, (all) => {
            const entry = Option.fromNullishOr(all.get(thread.id));
            const [value, next] = change(entry);
            const changed = new Map(all);

            Option.match(next, {
              onNone: () => changed.delete(thread.id),
              onSome: (replying) => changed.set(thread.id, replying),
            });

            return [[value, entry, next] as const, changed];
          });

          if (!Equal.equals(workOf(before), workOf(after))) {
            yield* comments.announce(thread.pageId);
          }

          return result;
        });

      /** The Agent's answer to the thread as it is now, or None when its Turn failed. */
      const turn = Effect.fn("CommentReplies.turn")(function* (thread: StoredThread, agent: Agent) {
        const page = yield* store.read(thread.pageId);
        const path = yield* store.pathOf(thread.pageId);
        const main = yield* mainAgent.get;
        const agents = yield* caw.agents;

        const candidates =
          agent.id === main.id
            ? Option.some(
                agents
                  .filter((other) => other.id !== main.id)
                  .map((other) => ({
                    id: other.id,
                    name: other.name,
                    handle: handleOf(other.name),
                    description: other.description,
                  })),
              )
            : Option.none();

        return yield* turnText(
          Effect.flatMap(chat.open(agent.id), (home) =>
            caw.runBackgroundTurn(
              agent.id,
              commentPrompt({
                page: { id: page.id, title: page.title, path },
                thread,
                chat: home.id,
                candidates,
              }),
            ),
          ),
          { pageId: thread.pageId, threadId: thread.id, agentId: agent.id },
        ).pipe(presence.during(thread.pageId, agent));
      });

      /** Runs the Agent's Turn, posts its answer, then the Turn owed after it. */
      function answer(id: ThreadId, agent: Agent): Effect.Effect<void> {
        return Effect.gen(function* () {
          // Threads are never removed, so the one being answered exists.
          const thread = yield* Effect.orDie(comments.thread(id));

          const text = yield* turn(thread, agent).pipe(
            Effect.catchTag("PageNotFound", () =>
              Effect.as(
                Effect.logInfo("Skipped a comment on a removed Page").pipe(
                  Effect.annotateLogs({ pageId: thread.pageId, threadId: id }),
                ),
                Option.none<string>(),
              ),
            ),
          );

          const { post, next } = yield* update(thread, (entry) => {
            const ended = Option.match(entry, {
              onNone: () => ({ post: true, next: Option.none<Replying>() }),
              onSome: answered,
            });

            return [ended, ended.next];
          });

          const posted = Option.filter(
            Option.map(text, (written) => written.trim()),
            (written) => post && written !== "",
          );

          if (Option.isSome(posted)) {
            yield* Effect.orDie(
              comments.reply(id, {
                text: posted.value,
                author: CommentAuthor.cases.Agent.make({
                  agentId: agent.id,
                  agentName: agent.name,
                }),
              }),
            );
          }

          if (Option.isSome(next)) {
            yield* FiberSet.run(jobs, answer(id, next.value.agent));
          }
        }).pipe(Effect.withSpan("CommentReplies.answer"));
      }

      /** Starts the answer to the person's new comment `text`, or owes it when an Agent is replying. */
      const ask = Effect.fn("CommentReplies.ask")(function* (thread: StoredThread, text: string) {
        const agents = yield* caw.agents;
        const pageAgent = yield* pageAgents.of(thread.pageId);

        const agent = yield* Option.match(answererOf({ text, thread, pageAgent, agents }), {
          onNone: () => mainAgent.get,
          onSome: Effect.succeed,
        });

        const start = yield* update(thread, (entry) => asked(entry, agent));

        if (start) {
          yield* FiberSet.run(jobs, answer(thread.id, agent));
        }
      });

      const open = Effect.fn("CommentReplies.open")(function* (
        pageId: PageId,
        { anchor, text }: NewThread,
      ) {
        const thread = yield* comments.open(pageId, { anchor, text, author: person });

        yield* ask(thread, text);

        return thread;
      });

      const reply = Effect.fn("CommentReplies.reply")(function* (id: ThreadId, { text }: NewReply) {
        const thread = yield* comments.reply(id, { text, author: person });

        yield* ask(thread, text);

        return thread;
      });

      const assign = Effect.fn("CommentReplies.assign")(function* (id: ThreadId, agentId: AgentId) {
        const agent = yield* caw.agent(agentId);
        const thread = yield* comments.thread(id);
        const start = yield* update(thread, (entry) => handedOver(entry, agent));

        if (start) {
          yield* FiberSet.run(jobs, answer(id, agent));
        }

        return agent;
      });

      return {
        workOf: (id: ThreadId) =>
          Effect.map(Ref.get(desk), (all) => workOf(Option.fromNullishOr(all.get(id)))),
        open,
        reply,
        assign,
      };
    }),
  );
}
