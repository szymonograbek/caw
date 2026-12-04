import { DateTime, Effect, Option, Random, Schema } from "effect";
import type { LoggedEvent } from "@gloaming/caw-plugin-sdk/event-log";
import { EventType } from "@gloaming/caw-plugin-sdk/event-log";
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

export class Trigger extends Schema.Class<Trigger, { readonly brand: unique symbol }>("Trigger")({
  id: TriggerId,
  /** The Agent whose profile checks the condition: the Conversation's Agent when it was added. */
  agentId: AgentId,
  conversationId: ConversationId,
  eventType: EventType,
  filters: Schema.Array(Filter),
  /** Plain language a small model checks each Event against, after the filters hold. */
  condition: Schema.Option(Schema.String),
  prompt: Schema.String,
  maxPerHour: MaxPerHour,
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
    `<event type="${event.type}" seq="${event.seq}" at="${DateTime.formatIso(event.at)}">`,
    eventJson(event),
    "</event>",
  ].join("\n");

/** A Trigger reacts only to Events of its type logged once it existed. */
export const reactsTo = (trigger: Trigger, event: LoggedEvent): boolean =>
  event.type === trigger.eventType && DateTime.isGreaterThanOrEqualTo(event.at, trigger.createdAt);
