import { WebMessage } from "@caw/plugin-web/web-message";
import { AgentId, ChannelMessageId } from "@gloaming/caw-plugin-sdk/ids";
import { DateTime, Option } from "effect";
import type { Conversation, Model } from "./model.ts";
import { Connection, Outbox, Page, SessionRequest, Turn } from "./model.ts";

/** Test data for the chat's stories and scenes. */
export const agentId = AgentId.make("agent-1");

export const chatMessage = (seq: number, role: "person" | "agent", text: string) =>
  new WebMessage({
    id: ChannelMessageId.make(`message-${seq}`),
    agentId,
    seq,
    role,
    text,
    at: DateTime.makeUnsafe(seq * 1000),
  });

const conversation: Conversation = {
  messages: [chatMessage(1, "person", "Hello")],
  draft: "",
  outbox: Outbox.Empty(),
  turn: Turn.Idle(),
  connection: Connection.Live(),
  sessionRequest: SessionRequest.None(),
  maybeNotice: Option.none(),
};

/** An open chat with one message from the person, changed by `overrides`. */
export const openChat = (overrides: Partial<Conversation>): Model => ({
  agentId,
  initialDraft: "",
  page: Page.Open({ conversation: { ...conversation, ...overrides } }),
});
