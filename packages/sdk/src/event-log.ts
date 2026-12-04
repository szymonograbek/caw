import type { Effect, Stream } from "effect";
import { Schema } from "effect";
import { PluginName } from "./ids.ts";

const segment = /^[a-z][a-z0-9_]*$/;

/** The part of an Event type after the dot: lowercase letters, digits and `_`, starting with a letter. */
export const EventName = Schema.String.check(
  Schema.isPattern(segment, {
    expected: "lowercase letters, digits and _, starting with a letter",
  }),
).pipe(Schema.brand("EventName"));

export type EventName = typeof EventName.Type;

/** Who logged an Event: core, `caw event emit` (`custom`), or the Plugin with that name. */
export const EventSource = Schema.Union([Schema.Literals(["core", "custom"]), PluginName]);

export type EventSource = typeof EventSource.Type;

/** `<source>.<name>`, such as `core.turn_ended` or `executor.email_received`. */
export const EventType = Schema.String.check(
  Schema.isPattern(/^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$/, { expected: "<source>.<name>" }),
).pipe(Schema.brand("EventType"));

export type EventType = typeof EventType.Type;

/** The type of the Events `source` logs under `name`. */
export const eventType = (source: EventSource, name: EventName): EventType =>
  EventType.make(`${source}.${name}`);

/** An Event type's two halves. */
export interface EventTypeParts {
  readonly source: EventSource;
  readonly name: EventName;
}

/**
 * Splits a type into its source and name. Every `EventType` has both, since
 * the schema admits only `<segment>.<segment>`.
 */
export const eventTypeParts = (type: EventType): EventTypeParts => {
  const dot = type.indexOf(".");
  const source = type.slice(0, dot);

  return {
    source: source === "core" || source === "custom" ? source : PluginName.make(source),
    name: EventName.make(type.slice(dot + 1)),
  };
};

/** An Event's place in the log. Later Events have greater numbers; numbers are never reused. */
export const EventSeq = Schema.Int.check(Schema.isGreaterThan(0)).pipe(Schema.brand("EventSeq"));

export type EventSeq = typeof EventSeq.Type;

/** A reader's position in the log: the last seq it handled, or `0` before the first Event. */
export type EventCursor = EventSeq | 0;

/** One Event in the log. */
export class LoggedEvent extends Schema.Class<LoggedEvent, { readonly brand: unique symbol }>(
  "LoggedEvent",
)({
  seq: EventSeq,
  type: EventType,
  data: Schema.Json,
  at: Schema.DateTimeUtc,
}) {}

/** A field of an Event's data that a reader can filter on. */
export const EventField = Schema.Struct({
  /** A dotted path into `data`, such as `account` or `from.address`. */
  path: Schema.String,
  summary: Schema.String,
});

export type EventField = typeof EventField.Type;

/** A kind of Event a source logs, listed by `caw event kinds` so an Agent knows what it can react to. */
export const EventKind = Schema.Struct({
  name: EventName,
  summary: Schema.String,
  fields: Schema.Array(EventField),
});

export type EventKind = typeof EventKind.Type;

/** Read access to the Event log. */
export interface EventLog {
  /**
   * Every Event after `seq`, in order, then each new one as it is logged. It
   * never skips or repeats an Event, also across the switch from replay to
   * following. It runs until interrupted.
   */
  readonly after: (seq: EventCursor) => Stream.Stream<LoggedEvent>;
  /** The newest Event's seq, `0` when the log is empty, so a new reader can start from now. */
  readonly latest: Effect.Effect<EventCursor>;
}

/** What `publishEvent` may add to an Event. */
export interface PublishOptions {
  /**
   * Makes publishing idempotent: an Event with the same type and key that is
   * still in the log makes this one a no-op.
   */
  readonly key?: string;
}
