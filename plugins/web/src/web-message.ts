import { AgentId, ChannelMessageId } from "@gloaming/caw-plugin-sdk/ids";
import { Schema } from "effect";

/** Who wrote a web chat message: the person using the UI, or the Agent replying. */
export const MessageRole = Schema.Literals(["person", "agent"]);

export type MessageRole = typeof MessageRole.Type;

/** One message of an Agent's web chat. `seq` counts up from 1 per Agent. */
export class WebMessage extends Schema.Class<WebMessage, { readonly brand: unique symbol }>(
  "WebMessage",
)({
  id: ChannelMessageId,
  agentId: AgentId,
  seq: Schema.Int,
  role: MessageRole,
  text: Schema.String,
  at: Schema.DateTimeUtcFromString,
}) {}

/** What `/agents/:id/stream` pushes, one Server-Sent Event each, named by `_tag`. */
export const WebStreamEvent = Schema.TaggedUnion({
  Message: { message: WebMessage },
  Typing: { active: Schema.Boolean },
  ToolCall: { id: Schema.String, name: Schema.String, input: Schema.Json },
});

export type WebStreamEvent = typeof WebStreamEvent.Type;
