import { Context, DateTime, Effect, Layer, Match, Option, Schedule, Schema, Stream } from "effect";
import type { EventSeq, LoggedEvent } from "@gloaming/caw-plugin-sdk/event-log";
import { EventSeq as EventSeqSchema } from "@gloaming/caw-plugin-sdk/event-log";
import type { ConversationId } from "@gloaming/caw-plugin-sdk/ids";
import { Caw, PluginContext } from "@gloaming/caw-plugin-sdk/plugin";
import { BackgroundFirings } from "./background-firings.ts";
import { eventAt } from "./event-lookup.ts";
import { firstMiss } from "./filter.ts";
import type { Trigger, TriggerId } from "./trigger.ts";
import { ConditionAnswer, conditionPrompt, reactsTo, taskText } from "./trigger.ts";
import type { Activity, NewTrigger } from "./trigger-store.ts";
import { TriggerStore } from "./trigger-store.ts";
import type { ConditionVerdict } from "./verdict.ts";
import {
  ConditionCheckFailed,
  EventNotFound,
  Reaction,
  TriggerNotFound,
  Verdict,
} from "./verdict.ts";

export interface TriggerSummary {
  readonly trigger: Trigger;
  /** The last delivered firing, and how many fired in the last 24 hours. */
  readonly activity: Activity;
}

/** The last Event the matching fiber finished with, kept in the Plugin's key-value store. */
const cursorKey = "cursor";
const Cursor = Schema.Union([Schema.Literal(0), EventSeqSchema]);

/** One attempt at a condition; the model is asked again on failure, with backoff. */
const conditionTimeout = "60 seconds";
const conditionRetry = { schedule: Schedule.exponential("2 seconds"), times: 3 } as const;

/**
 * Owns Triggers and the fiber that matches logged Events against them. The
 * fiber resumes from the saved cursor, so Events logged while Caw was down
 * are handled at start; a new install starts at the newest Event. A chat
 * firing is delivered by the fiber; a background one is left to `BackgroundFirings`.
 */
export class Triggers extends Context.Service<
  Triggers,
  {
    readonly add: (trigger: NewTrigger) => Effect.Effect<Trigger>;
    readonly list: (
      conversationId: Option.Option<ConversationId>,
    ) => Effect.Effect<ReadonlyArray<TriggerSummary>>;
    readonly remove: (id: TriggerId) => Effect.Effect<boolean>;
    /** Judges a logged Event as the fiber would, without the hourly limit, writing and delivering nothing. */
    readonly check: (
      id: TriggerId,
      seq: EventSeq,
    ) => Effect.Effect<Verdict, TriggerNotFound | EventNotFound | ConditionCheckFailed>;
  }
>()("@caw/plugin-triggers/Triggers") {
  static readonly layer = Layer.effect(
    Triggers,
    Effect.gen(function* () {
      const caw = yield* Caw;
      const plugin = yield* PluginContext;
      const store = yield* TriggerStore;
      const background = yield* BackgroundFirings;

      /** Asks the Trigger's Agent's small model; a Trigger without a condition matches. */
      const judgeCondition = Effect.fn("Triggers.judgeCondition")(function* (
        trigger: Trigger,
        event: LoggedEvent,
      ): Effect.fn.Return<ConditionVerdict, ConditionCheckFailed> {
        if (Option.isNone(trigger.condition)) {
          return Verdict.Matched({ reason: Option.none() });
        }

        const answer = yield* caw
          .answer({
            agentId: trigger.agentId,
            prompt: conditionPrompt(trigger.condition.value, event),
            schema: ConditionAnswer,
          })
          .pipe(
            Effect.timeout(conditionTimeout),
            Effect.retry(conditionRetry),
            Effect.mapError((cause) => new ConditionCheckFailed({ triggerId: trigger.id, cause })),
          );

        return answer.matches
          ? Verdict.Matched({ reason: Option.some(answer.reason) })
          : Verdict.ConditionUnmet({ reason: answer.reason });
      });

      /** Delivers a firing already written `pending`, then marks it `delivered`. */
      const deliver = Effect.fn("Triggers.deliver")(function* (
        trigger: Trigger,
        event: LoggedEvent,
        reason: Option.Option<string>,
      ) {
        const delivered = yield* caw
          .deliverTask(trigger.conversationId, taskText(trigger, event, reason))
          .pipe(
            Effect.as(true),
            Effect.catchTag("ConversationNotFound", () =>
              Effect.logWarning("Removed a Trigger whose Conversation is gone").pipe(
                Effect.andThen(store.remove(trigger.id)),
                Effect.as(false),
              ),
            ),
          );

        const now = yield* DateTime.now;

        if (delivered) {
          yield* store.record(trigger.id, event.seq, { status: "delivered" }, now);
        }
      });

      const skip = (id: TriggerId, seq: EventSeq, reason: string) =>
        Effect.flatMap(DateTime.now, (now) =>
          store.record(id, seq, { status: "skipped", reason }, now),
        );

      const fire = (trigger: Trigger, event: LoggedEvent, reason: Option.Option<string>) =>
        Match.value(trigger.mode).pipe(
          Match.when("chat", () => deliver(trigger, event, reason)),
          Match.when("background", () => background.wake),
          Match.exhaustive,
        );

      /** What to do with an Event for a Trigger, cheapest checks first. */
      const decide = Effect.fn("Triggers.decide")(function* (trigger: Trigger, event: LoggedEvent) {
        const handled = Option.isSome(yield* store.firingStatus(trigger.id, event.seq));

        if (handled || !reactsTo(trigger, event)) {
          return Reaction.Ignore();
        }

        if (Option.isSome(firstMiss(trigger.filters, event.data))) {
          return Reaction.Ignore();
        }

        const now = yield* DateTime.now;

        const { firedSince } = yield* store.activity(
          trigger.id,
          DateTime.subtract(now, { hours: 1 }),
        );

        if (firedSince >= trigger.maxPerHour) {
          return Reaction.Skip({
            reason: `over its limit of ${trigger.maxPerHour} firings an hour`,
          });
        }

        const verdict = yield* judgeCondition(trigger, event).pipe(
          Effect.catchTag("ConditionCheckFailed", (error) =>
            Effect.logError("A Trigger's condition check failed", error.cause).pipe(
              Effect.as(Verdict.ConditionUnmet({ reason: "condition check failed" })),
            ),
          ),
        );

        return Match.valueTags(verdict, {
          Matched: ({ reason }) => Reaction.Fire({ reason }),
          ConditionUnmet: ({ reason }) => Reaction.Skip({ reason }),
        });
      });

      /**
       * Every step is safe to repeat: an Event read again after a crash finds
       * its firing row and is left alone, and a `pending` row is delivered or
       * run again at start.
       */
      const react = Effect.fn("Triggers.react")(
        function* (trigger: Trigger, event: LoggedEvent) {
          const reaction = yield* decide(trigger, event);
          const now = yield* DateTime.now;

          yield* Reaction.$match(reaction, {
            Ignore: () => Effect.void,
            Skip: ({ reason }) => skip(trigger.id, event.seq, reason),
            Fire: ({ reason }) =>
              store
                .record(trigger.id, event.seq, { status: "pending", reason }, now)
                .pipe(Effect.andThen(fire(trigger, event, reason))),
          });
        },
        (effect, trigger, event) =>
          Effect.annotateLogs(effect, { triggerId: trigger.id, eventSeq: event.seq }),
      );

      const handle = Effect.fn("Triggers.handle")(function* (event: LoggedEvent) {
        const triggers = yield* store.onType(event.type);

        yield* Effect.forEach(triggers, (trigger) => react(trigger, event), { discard: true });
        yield* plugin.set(cursorKey, Cursor, event.seq);
      });

      /** Chat firings a crash left between writing `pending` and `delivered`. */
      const deliverPending = Effect.gen(function* () {
        const pending = yield* store.pending("chat");

        yield* Effect.forEach(
          pending,
          ({ trigger, eventSeq, reason }) =>
            Effect.flatMap(
              eventAt(caw.eventLog, eventSeq),
              Option.match({
                onNone: () => skip(trigger.id, eventSeq, "the Event is no longer in the log"),
                onSome: (event) => deliver(trigger, event, reason),
              }),
            ),
          { discard: true },
        );
      });

      const cursor = yield* plugin.get(cursorKey, Cursor).pipe(
        Effect.flatMap(
          Option.match({
            onSome: Effect.succeed,
            onNone: () =>
              caw.eventLog.latest.pipe(
                Effect.tap((latest) => plugin.set(cursorKey, Cursor, latest)),
              ),
          }),
        ),
      );

      yield* Effect.forkScoped(
        deliverPending.pipe(Effect.andThen(Stream.runForEach(caw.eventLog.after(cursor), handle))),
      );

      const findTrigger = (id: TriggerId) =>
        store.get(id).pipe(
          Effect.flatMap(Effect.fromOption),
          Effect.mapError(() => new TriggerNotFound({ triggerId: id })),
        );

      const check = Effect.fn("Triggers.check")(function* (id: TriggerId, seq: EventSeq) {
        const trigger = yield* findTrigger(id);

        const event = yield* eventAt(caw.eventLog, seq).pipe(
          Effect.flatMap(Effect.fromOption),
          Effect.mapError(() => new EventNotFound({ seq })),
        );

        if (event.type !== trigger.eventType) {
          return Verdict.OtherType();
        }

        const missed = firstMiss(trigger.filters, event.data);

        if (Option.isSome(missed)) {
          return Verdict.FilterMissed({ filter: missed.value });
        }

        return yield* judgeCondition(trigger, event);
      });

      const list = Effect.fn("Triggers.list")(function* (
        conversationId: Option.Option<ConversationId>,
      ) {
        const now = yield* DateTime.now;
        const dayAgo = DateTime.subtract(now, { days: 1 });
        const triggers = yield* store.list(conversationId);

        return yield* Effect.forEach(triggers, (trigger) =>
          Effect.map(store.activity(trigger.id, dayAgo), (activity) => ({ trigger, activity })),
        );
      });

      return { add: store.add, list, remove: store.remove, check };
    }),
  );
}
