import { Effect, Option, Stream } from "effect";
import type {
  EventCursor,
  EventLog,
  EventType,
  LoggedEvent,
} from "@gloaming/caw-plugin-sdk/event-log";
import { EventSeq } from "@gloaming/caw-plugin-sdk/event-log";

/*
 * The SDK's Event log only replays and follows. Both lookups stop at the
 * newest seq read first, since following past it would wait for an Event
 * that may never come.
 */

const cursorBefore = (seq: EventSeq): EventCursor => (seq === 1 ? 0 : EventSeq.make(seq - 1));

/** The Event at `seq`, or none when it was never logged or is too old to be kept. */
export const eventAt = (log: EventLog, seq: EventSeq): Effect.Effect<Option.Option<LoggedEvent>> =>
  Effect.flatMap(log.latest, (latest) =>
    seq > latest
      ? Effect.succeedNone
      : log
          .after(cursorBefore(seq))
          .pipe(Stream.runHead, Effect.map(Option.filter((event) => event.seq === seq))),
  );

/** Whether any Event of `type` is in the log. */
export const hasLogged = (log: EventLog, type: EventType): Effect.Effect<boolean> =>
  Effect.flatMap(log.latest, (latest) =>
    latest === 0
      ? Effect.succeed(false)
      : log.after(0).pipe(
          Stream.takeUntil((event) => event.seq >= latest),
          Stream.filter((event) => event.type === type),
          Stream.runHead,
          Effect.map(Option.isSome),
        ),
  );
