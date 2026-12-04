import type { EventKind } from "@gloaming/caw-plugin-sdk/event-log";
import { EventName, eventType } from "@gloaming/caw-plugin-sdk/event-log";
import { AgentId, ConversationId, SessionId } from "@gloaming/caw-plugin-sdk/ids";
import { Schema } from "effect";

const turnEndedName = EventName.make("turn_ended");

/** `core.turn_ended`, logged when any Turn ends, a Background Turn's too. */
export const turnEndedType = eventType("core", turnEndedName);

export const TurnEndedData = Schema.Struct({
  agentId: AgentId,
  sessionId: SessionId,
  /** `null` for a Background Turn, which belongs to no Conversation. */
  conversationId: Schema.NullOr(ConversationId),
  outcome: Schema.Literals(["completed", "interrupted", "failed"]),
  background: Schema.Boolean,
});

/** The kinds of Event core logs itself, listed first by `caw event kinds`. */
export const coreEventKinds: ReadonlyArray<EventKind> = [
  {
    name: turnEndedName,
    summary: "An Agent's Turn ended, in a Conversation or in the background",
    fields: [
      { path: "agentId", summary: "The Agent whose Turn it was" },
      { path: "sessionId", summary: "The Session the Turn ran in" },
      { path: "conversationId", summary: "The Conversation, or null for a Background Turn" },
      { path: "outcome", summary: "completed, interrupted or failed" },
      { path: "background", summary: "true for a Background Turn" },
    ],
  },
];
