import { Data } from "effect";
import type { Agent } from "./agent.ts";
import type { ChannelMessage } from "./channel.ts";
import type { Conversation, Session } from "./conversation.ts";
import type { HarnessEvent, SessionStart } from "./harness.ts";
import type { AgentId, ChannelMessageId, ConversationId, PluginName, SessionId } from "./ids.ts";

export type SessionCloseReason =
  | "idle"
  | "evicted"
  | "reset"
  | "profile-changed"
  | "plugins-changed"
  | "shutdown"
  /** A Background Turn's Session closes when its one Turn ends. */
  | "finished";

export type TurnOutcome = "completed" | "interrupted" | "failed";

/** Everything core announces. Plugins observe these; they cannot change them. */
export type CawEvent = Data.TaggedEnum<{
  DaemonStarted: {};
  DaemonStopping: {};
  MessageReceived: { readonly conversation: Conversation; readonly message: ChannelMessage };
  AgentCreated: { readonly agent: Agent };
  ConversationCreated: { readonly conversation: Conversation };
  SessionOpened: { readonly session: Session; readonly start: SessionStart };
  SessionClosed: { readonly sessionId: SessionId; readonly reason: SessionCloseReason };
  SessionLost: { readonly sessionId: SessionId; readonly replacement: SessionId };
  /** A Background Turn is about to send `prompt` to its Session; published right before its TurnStarted. */
  BackgroundTurnStarted: {
    readonly sessionId: SessionId;
    readonly agentId: AgentId;
    readonly prompt: string;
  };
  TurnStarted: { readonly sessionId: SessionId };
  TurnEnded: { readonly sessionId: SessionId; readonly outcome: TurnOutcome };
  HarnessEventReceived: { readonly sessionId: SessionId; readonly event: HarnessEvent };
  /** Not published for a Background Turn, which posts nothing. */
  ReplySent: {
    readonly conversationId: ConversationId;
    readonly messageIds: ReadonlyArray<ChannelMessageId>;
    readonly text: string;
  };
  /** A scheduled prompt was delivered to `conversationId` as a `<task>` Turn. */
  TaskDelivered: { readonly conversationId: ConversationId; readonly prompt: string };
  PluginEnabled: { readonly plugin: PluginName };
  PluginDisabled: { readonly plugin: PluginName };
}>;

export const CawEvent = Data.taggedEnum<CawEvent>();
