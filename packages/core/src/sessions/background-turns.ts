import type { Agent } from "@gloaming/caw-plugin-sdk/agent";
import { Session, SessionOwner } from "@gloaming/caw-plugin-sdk/conversation";
import type { TurnOutcome } from "@gloaming/caw-plugin-sdk/events";
import { CawEvent } from "@gloaming/caw-plugin-sdk/events";
import type { LiveSession, SessionNotFound } from "@gloaming/caw-plugin-sdk/harness";
import { HarnessError, HarnessEvent, SessionStart } from "@gloaming/caw-plugin-sdk/harness";
import type { AgentId, SessionId } from "@gloaming/caw-plugin-sdk/ids";
import { AgentNotFound } from "@gloaming/caw-plugin-sdk/plugin";
import type { Profile } from "@gloaming/caw-plugin-sdk/profile";
import { Array, Context, Duration, Effect, Exit, Layer, Match, Option, Stream } from "effect";
import { EventBus } from "../events/event-bus.ts";
import { DaemonConfig } from "../home/daemon-config.ts";
import { SessionRouting } from "../routing/session-routing.ts";
import { Agents } from "../store/agents.ts";
import { newSessionId } from "../store/new-ids.ts";
import { Sessions } from "../store/sessions.ts";
import { HarnessSessions } from "./harness-sessions.ts";
import { TurnEnds } from "./turn-ends.ts";

const backgroundPrompt =
  "You are Caw, working on a background task for this Agent. Nobody is chatting with you: nothing you write is posted to any Channel or person, and your final reply goes back only to the Plugin that asked for the task. Run `caw guide` to learn how to control Caw (schedules, memory, profiles, plugins).";

const endsTurn = (event: HarnessEvent) =>
  HarnessEvent.$is("TurnEnded")(event) || HarnessEvent.$is("Failed")(event);

/** A new Session cannot be lost, but the Harness contract allows it. */
const sessionLost = (profile: Profile, cause: SessionNotFound) =>
  new HarnessError({ harness: profile.harness, message: "The Harness lost the Session.", cause });

const outcomeOf = (exit: Exit.Exit<unknown, unknown>): TurnOutcome =>
  Exit.isSuccess(exit) ? "completed" : Exit.hasInterrupts(exit) ? "interrupted" : "failed";

/**
 * Runs Background Turns: one Turn for an Agent in a fresh Session of its own,
 * outside the live-Session pool. Its Session belongs to no Conversation, so it
 * posts nothing and never becomes a Conversation's current Session.
 */
export class BackgroundTurns extends Context.Service<
  BackgroundTurns,
  {
    /** The Turn's assistant text blocks, joined by blank lines. */
    readonly run: (
      agentId: AgentId,
      prompt: string,
    ) => Effect.Effect<string, HarnessError | AgentNotFound>;
  }
>()("@caw/core/BackgroundTurns") {
  static readonly layer = Layer.effect(
    BackgroundTurns,
    Effect.gen(function* () {
      const config = yield* DaemonConfig;
      const agents = yield* Agents;
      const routing = yield* SessionRouting;
      const sessions = yield* Sessions;
      const harnessSessions = yield* HarnessSessions;
      const bus = yield* EventBus;
      const turnEnds = yield* TurnEnds;

      const find = (agentId: AgentId) =>
        agents.get(agentId).pipe(
          Effect.flatMap(Effect.fromOption),
          Effect.mapError(() => new AgentNotFound({ agentId })),
        );

      const profileOf = (agent: Agent) =>
        routing
          .profileOf(agent)
          .pipe(
            Effect.catchTag("NoHarnessRegistered", (cause) =>
              Effect.fail(
                new HarnessError({ harness: "none", message: "No Harness is registered.", cause }),
              ),
            ),
          );

      /** Collects the Turn's text until it ends; a failed or cut-short Turn is a `HarnessError`. */
      const replyOf = (live: LiveSession, sessionId: SessionId, profile: Profile) =>
        Effect.gen(function* () {
          const events = yield* live.events.pipe(
            Stream.tap((event) => bus.publish(CawEvent.HarnessEventReceived({ sessionId, event }))),
            Stream.takeUntil(endsTurn),
            Stream.runCollect,
          );

          const texts = events.flatMap((event) =>
            HarnessEvent.$is("Text")(event) ? [event.text] : [],
          );

          const end = Option.filter(Array.last(events), endsTurn);

          if (Option.isNone(end)) {
            return yield* new HarnessError({
              harness: profile.harness,
              message: "The Session ended before its Turn did.",
              cause: undefined,
            });
          }

          if (HarnessEvent.$is("Failed")(end.value)) {
            return yield* Match.valueTags(end.value.error, {
              HarnessError: Effect.fail,
              SessionNotFound: (cause) => Effect.fail(sessionLost(profile, cause)),
            });
          }

          return texts.join("\n\n");
        });

      const runTurn = (
        live: LiveSession,
        turn: { session: Session; agent: Agent; profile: Profile },
        prompt: string,
      ) =>
        Effect.gen(function* () {
          yield* live.send(prompt);

          return yield* replyOf(live, turn.session.id, turn.profile);
        }).pipe(
          Effect.timeoutOrElse({
            duration: config.backgroundTurnTimeout,
            orElse: () =>
              Effect.fail(
                new HarnessError({
                  harness: turn.profile.harness,
                  message: `The Background Turn took longer than ${Duration.format(config.backgroundTurnTimeout)}.`,
                  cause: undefined,
                }),
              ),
          }),
          Effect.onExit((exit) =>
            turnEnds.announce({
              session: turn.session,
              agentId: turn.agent.id,
              outcome: outcomeOf(exit),
            }),
          ),
        );

      const run = Effect.fn("BackgroundTurns.run")(function* (agentId: AgentId, prompt: string) {
        const agent = yield* find(agentId);
        const profile = yield* profileOf(agent);

        const session = new Session({
          id: yield* newSessionId,
          owner: SessionOwner.cases.Background.make({ agentId }),
          harness: profile.harness,
          profile: profile.name,
          status: "live",
          forkedFrom: Option.none(),
        });

        yield* sessions.insert(session);

        return yield* Effect.gen(function* () {
          const live = yield* harnessSessions.open({
            agent,
            session,
            profile,
            start: SessionStart.New(),
            cawPrompt: backgroundPrompt,
          });

          yield* bus.publish(
            CawEvent.BackgroundTurnStarted({ sessionId: session.id, agentId, prompt }),
          );
          yield* bus.publish(CawEvent.TurnStarted({ sessionId: session.id }));

          return yield* runTurn(live, { session, agent, profile }, prompt);
        }).pipe(
          Effect.scoped,
          Effect.catchTag("SessionNotFound", (cause) => Effect.fail(sessionLost(profile, cause))),
          Effect.ensuring(
            Effect.andThen(
              sessions.setStatus(session.id, "closed"),
              bus.publish(CawEvent.SessionClosed({ sessionId: session.id, reason: "finished" })),
            ),
          ),
          Effect.annotateLogs({ agentId, sessionId: session.id }),
        );
      });

      return { run };
    }),
  );
}
