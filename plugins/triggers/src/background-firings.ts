import { Array, Context, DateTime, Effect, Layer, Option, Queue } from "effect";
import type { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import type { ConversationNotFound } from "@gloaming/caw-plugin-sdk/plugin";
import { Caw } from "@gloaming/caw-plugin-sdk/plugin";
import { eventAt } from "./event-lookup.ts";
import type { FiringRef } from "./trigger.ts";
import { backgroundPrompt, printFiringRef, tellText } from "./trigger.ts";
import type { FiringOutcome, PendingFiring } from "./trigger-store.ts";
import { TriggerStore } from "./trigger-store.ts";
import { ChatFiring, FiringFinished, FiringNotFound, NotTriggerAgent } from "./verdict.ts";

/**
 * Runs background firings' Turns in a fiber of its own, one at a time, so a
 * Turn of up to 10 minutes never holds up matching, and passes on what a Turn
 * tells. A firing stays `pending` while its Turn runs, so one cut short by a
 * restart runs again at start.
 */
export class BackgroundFirings extends Context.Service<
  BackgroundFirings,
  {
    /** Has the fiber run the pending background firings, after one was written. */
    readonly wake: Effect.Effect<void>;
    /**
     * Delivers `message` from a background firing's Turn into its Trigger's
     * Conversation. A gone Conversation removes the Trigger.
     */
    readonly tell: (request: {
      readonly ref: FiringRef;
      readonly agentId: AgentId;
      readonly message: string;
    }) => Effect.Effect<
      void,
      FiringNotFound | ChatFiring | FiringFinished | NotTriggerAgent | ConversationNotFound
    >;
  }
>()("@caw/plugin-triggers/BackgroundFirings") {
  static readonly layer = Layer.effect(
    BackgroundFirings,
    Effect.gen(function* () {
      const caw = yield* Caw;
      const store = yield* TriggerStore;
      const work = yield* Queue.sliding<void>(1);

      const run = Effect.fn("BackgroundFirings.run")(
        function* ({ trigger, eventSeq, reason }: PendingFiring) {
          const event = yield* eventAt(caw.eventLog, eventSeq);

          const outcome = yield* Option.match(event, {
            onNone: () =>
              Effect.succeed<FiringOutcome>({
                status: "skipped",
                reason: "the Event is no longer in the log",
              }),
            onSome: (found) =>
              caw.runBackgroundTurn(trigger.agentId, backgroundPrompt(trigger, found, reason)).pipe(
                Effect.as<FiringOutcome>({ status: "delivered" }),
                Effect.catch((error) =>
                  Effect.logError("A Trigger's Background Turn failed", error).pipe(
                    Effect.as<FiringOutcome>({
                      status: "skipped",
                      reason: "background turn failed",
                    }),
                  ),
                ),
              ),
          });

          const now = yield* DateTime.now;

          yield* store.record(trigger.id, eventSeq, outcome, now);
        },
        (effect, { trigger, eventSeq }) =>
          Effect.annotateLogs(effect, { triggerId: trigger.id, eventSeq }),
      );

      /**
       * Reads the oldest pending firing again after each Turn, so one written
       * meanwhile runs next in Event order and a removed Trigger's is gone.
       */
      const runPending = Effect.gen(function* () {
        let next = Array.head(yield* store.pending("background"));

        while (Option.isSome(next)) {
          yield* run(next.value);
          next = Array.head(yield* store.pending("background"));
        }
      });

      const wake = Queue.offer(work, undefined);

      yield* wake;
      yield* Effect.forkScoped(Effect.forever(Queue.take(work).pipe(Effect.andThen(runPending))));

      const tell = Effect.fn("BackgroundFirings.tell")(function* ({
        ref,
        agentId,
        message,
      }: {
        readonly ref: FiringRef;
        readonly agentId: AgentId;
        readonly message: string;
      }) {
        const printed = printFiringRef(ref);
        const trigger = yield* store.get(ref.triggerId);
        const status = yield* store.firingStatus(ref.triggerId, ref.eventSeq);

        if (Option.isNone(trigger) || Option.isNone(status)) {
          return yield* new FiringNotFound({ ref: printed });
        }

        if (trigger.value.mode === "chat") {
          return yield* new ChatFiring({ ref: printed });
        }

        if (trigger.value.agentId !== agentId) {
          return yield* new NotTriggerAgent({ ref: printed, agentId: trigger.value.agentId });
        }

        if (status.value !== "pending") {
          return yield* new FiringFinished({ ref: printed });
        }

        const event = yield* eventAt(caw.eventLog, ref.eventSeq);

        return yield* caw
          .deliverTask(trigger.value.conversationId, tellText(trigger.value, ref, event, message))
          .pipe(
            Effect.tapError(() =>
              Effect.logWarning("Removed a Trigger whose Conversation is gone").pipe(
                Effect.andThen(store.remove(ref.triggerId)),
              ),
            ),
          );
      });

      return { wake, tell };
    }),
  );
}
