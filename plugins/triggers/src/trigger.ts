import { DateTime, Effect, Option, Random, Result, Schema } from "effect";
import type { LoggedEvent } from "@gloaming/caw-plugin-sdk/event-log";
import { EventSeq, EventType } from "@gloaming/caw-plugin-sdk/event-log";
import { AgentId, ConversationId } from "@gloaming/caw-plugin-sdk/ids";
import { Filter } from "./filter.ts";

export const TriggerId = Schema.String.check(
  Schema.isPattern(/^trg_[a-z0-9]{10}$/, { expected: "trg_ and 10 lowercase letters or digits" }),
).pipe(Schema.brand("TriggerId"));

export type TriggerId = typeof TriggerId.Type;

const idAlphabet = "abcdefghijklmnopqrstuvwxyz0123456789";

export const randomTriggerId: Effect.Effect<TriggerId> = Effect.map(
  Effect.forEach(Array.from({ length: 10 }), () =>
    Random.nextIntBetween(0, idAlphabet.length, { halfOpen: true }),
  ),
  (indices) => TriggerId.make(`trg_${indices.map((index) => idAlphabet[index]).join("")}`),
);

/** How many times a Trigger may fire in any hour before further firings are skipped. */
export const MaxPerHour = Schema.Int.check(Schema.isGreaterThan(0));

/**
 * How a firing reaches the person: `chat` delivers it to the Conversation as a
 * task; `background` runs it as a Background Turn that posts only what the
 * Agent passes on with `caw trigger tell`.
 */
export const TriggerMode = Schema.Literals(["chat", "background"]);

export type TriggerMode = typeof TriggerMode.Type;

export class Trigger extends Schema.Class<Trigger, { readonly brand: unique symbol }>("Trigger")({
  id: TriggerId,
  /** The Agent that checks the condition and takes background Turns: the Conversation's Agent when it was added. */
  agentId: AgentId,
  conversationId: ConversationId,
  eventType: EventType,
  filters: Schema.Array(Filter),
  /** Plain language a small model checks each Event against, after the filters hold. */
  condition: Schema.Option(Schema.String),
  prompt: Schema.String,
  maxPerHour: MaxPerHour,
  mode: TriggerMode,
  createdAt: Schema.DateTimeUtc,
}) {}

/** What the small model answers about a condition. */
export const ConditionAnswer = Schema.Struct({
  matches: Schema.Boolean,
  reason: Schema.String,
});

const JsonText = Schema.fromJsonString(Schema.Json);
const encodeJson = Schema.encodeSync(JsonText);

/**
 * The data as JSON with `<` escaped, which JSON allows, so text inside an
 * Event (an email subject) can never close the `<event>` block around it.
 */
const eventJson = (event: LoggedEvent): string => encodeJson(event.data).replaceAll("<", "\\u003c");

export const conditionPrompt = (condition: string, event: LoggedEvent): string =>
  `Decide whether an Event meets a condition.

Condition: ${condition}

Event type: ${event.type}
Event data (JSON): ${eventJson(event)}

Set "matches" to true only when the Event meets the condition. Set "reason" to one sentence saying why.`;

const eventBlock = (event: LoggedEvent): string =>
  [
    `<event type="${event.type}" seq="${event.seq}" at="${DateTime.formatIso(event.at)}">`,
    eventJson(event),
    "</event>",
  ].join("\n");

/** What the Agent gets when a Trigger fires: the prompt, why it fired and the Event. */
export const taskText = (
  trigger: Trigger,
  event: LoggedEvent,
  reason: Option.Option<string>,
): string =>
  [
    trigger.prompt,
    "",
    `Trigger ${trigger.id} fired on ${event.type} (Event ${event.seq}).`,
    ...Option.match(reason, { onNone: () => [], onSome: (text) => [`Why it matched: ${text}`] }),
    "",
    eventBlock(event),
  ].join("\n");

/** One Trigger's firing on one Event, written `<trigger id>:<event seq>`. */
export interface FiringRef {
  readonly triggerId: TriggerId;
  readonly eventSeq: EventSeq;
}

export const printFiringRef = (ref: FiringRef): string => `${ref.triggerId}:${ref.eventSeq}`;

const decodeTriggerId = Schema.decodeUnknownOption(TriggerId);

const decodeEventSeq = Schema.decodeUnknownOption(
  Schema.FiniteFromString.pipe(Schema.decodeTo(EventSeq)),
);

export const parseFiringRef = (text: string): Result.Result<FiringRef, string> => {
  const separator = text.lastIndexOf(":");

  const ref = Option.all({
    triggerId: decodeTriggerId(text.slice(0, separator)),
    eventSeq: decodeEventSeq(text.slice(separator + 1)),
  });

  return Result.fromOption(
    ref,
    () => `${text} is not a firing reference such as trg_abc123defg:42.`,
  );
};

/**
 * What the Agent works on in a background firing's Turn. The Turn's text
 * goes nowhere, so the Agent speaks up through `caw trigger tell`.
 */
export const backgroundPrompt = (
  trigger: Trigger,
  event: LoggedEvent,
  reason: Option.Option<string>,
): string => {
  const ref = printFiringRef({ triggerId: trigger.id, eventSeq: event.seq });

  return [
    taskText(trigger, event, reason),
    "",
    `This is quiet background work: nobody sees what you write here. When the person needs to know something, run \`caw trigger tell ${ref} "<message>"\`, which delivers the message to the chat where they agreed this Trigger, so they can reply to it. Otherwise finish without it.`,
  ].join("\n");
};

/**
 * What the chat Agent gets when background work on a Trigger has something
 * for the person, with the Event when the log still holds it.
 */
export const tellText = (
  trigger: Trigger,
  ref: FiringRef,
  event: Option.Option<LoggedEvent>,
  message: string,
): string =>
  [
    `Your background work on Trigger ${trigger.id} (${trigger.eventType}, Event ${ref.eventSeq}) found something the person should know. Pass it on to them:`,
    "",
    message,
    ...Option.match(event, { onNone: () => [], onSome: (found) => ["", eventBlock(found)] }),
  ].join("\n");

/** A Trigger reacts only to Events of its type logged once it existed. */
export const reactsTo = (trigger: Trigger, event: LoggedEvent): boolean =>
  event.type === trigger.eventType && DateTime.isGreaterThanOrEqualTo(event.at, trigger.createdAt);
