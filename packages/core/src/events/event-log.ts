import type {
  EventCursor,
  EventType,
  LoggedEvent,
  PublishOptions,
} from "@gloaming/caw-plugin-sdk/event-log";
import {
  Array,
  Context,
  DateTime,
  Duration,
  Effect,
  Layer,
  Option,
  PubSub,
  Ref,
  Schedule,
  Stream,
} from "effect";
import type { Schema } from "effect";
import { LoggedEvents } from "../store/logged-events.ts";

/** How long an Event stays in the log. */
const retention = Duration.days(30);

/** How many Events a reader loads per query while it catches up. */
const pageSize = 100;

/**
 * The durable Event log: Events are rows in `events`, written before any
 * reader hears of them. Opening it deletes Events older than 30 days, and it
 * does so again once a day while open.
 */
export class EventLog extends Context.Service<
  EventLog,
  {
    /** Logs the Event and wakes the readers; `None` when its type and key are already logged. */
    readonly publish: (
      type: EventType,
      data: Schema.Json,
      options: PublishOptions,
    ) => Effect.Effect<Option.Option<LoggedEvent>>;
    /** Every Event after `seq`, in order, then each new one; never skips or repeats one. */
    readonly after: (seq: EventCursor) => Stream.Stream<LoggedEvent>;
    readonly latest: Effect.Effect<EventCursor>;
    /** Up to `limit` Events, newest first, only of `type` when given. */
    readonly newest: (options: {
      readonly type: Option.Option<EventType>;
      readonly limit: number;
    }) => Effect.Effect<ReadonlyArray<LoggedEvent>>;
  }
>()("@caw/core/EventLog") {
  static readonly layer = Layer.effect(
    EventLog,
    Effect.gen(function* () {
      const rows = yield* LoggedEvents;
      // A wake carries no Event: each reader re-reads the table from its own
      // cursor, so a missed or merged wake can never lose or repeat an Event.
      // `replay` hands each new reader one wake, which starts its catch-up
      // read only after it subscribed, so nothing logged in between is missed.
      const wakes = yield* PubSub.sliding<void>({ capacity: 1, replay: 1 });

      yield* PubSub.publish(wakes, undefined);

      const prune = Effect.gen(function* () {
        const now = yield* DateTime.now;
        const cutoff = DateTime.subtract(now, { days: Duration.toDays(retention) });
        const deleted = yield* rows.deleteBefore(cutoff);

        if (deleted > 0) {
          yield* Effect.logInfo("Deleted old Events").pipe(Effect.annotateLogs({ deleted }));
        }
      });

      yield* prune;
      yield* Effect.forkScoped(Effect.schedule(prune, Schedule.spaced(Duration.days(1))));

      /** Pages through every Event after the cursor, moving it past each page. */
      const unread = (cursor: Ref.Ref<EventCursor>) =>
        Stream.paginate(undefined, () =>
          Effect.gen(function* () {
            const from = yield* Ref.get(cursor);
            const page = yield* rows.after(from, pageSize);

            yield* Option.match(Array.last(page), {
              onNone: () => Effect.void,
              onSome: (last) => Ref.set(cursor, last.seq),
            });

            return [page, page.length === pageSize ? Option.some(undefined) : Option.none()];
          }),
        );

      return {
        publish: Effect.fn("EventLog.publish")(function* (
          type: EventType,
          data: Schema.Json,
          options: PublishOptions,
        ) {
          const logged = yield* rows.insert({
            type,
            data,
            key: Option.fromNullishOr(options.key),
          });

          if (Option.isSome(logged)) {
            yield* PubSub.publish(wakes, undefined);
          }

          return logged;
        }),
        after: (seq: EventCursor) =>
          Stream.unwrap(
            Effect.map(Ref.make(seq), (cursor) =>
              Stream.fromPubSub(wakes).pipe(Stream.flatMap(() => unread(cursor))),
            ),
          ),
        latest: rows.latest,
        newest: rows.newest,
      };
    }),
  );
}
