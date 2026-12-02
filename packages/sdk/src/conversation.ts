import { Schema } from "effect";
import {
  AgentId,
  ChannelName,
  ConversationId,
  ExternalConversationId,
  HarnessName,
  ProfileName,
  SessionId,
} from "./ids.ts";

/**
 * `threaded`: each top-level message opens a thread with its own Session.
 * `inline`: the Conversation is one Session; a thread a person opens Forks it.
 */
export const ReplyMode = Schema.Literals(["threaded", "inline"]);

export type ReplyMode = typeof ReplyMode.Type;

export class Conversation extends Schema.Class<Conversation, { readonly brand: unique symbol }>(
  "Conversation",
)({
  id: ConversationId,
  channel: ChannelName,
  externalId: ExternalConversationId,
  /** Set for threads, which are bound to their top-level parent's Agent. */
  parentId: Schema.Option(ConversationId),
  /** The Agent that owns this Conversation's Workspace, profile and Memory. */
  agentId: AgentId,
  replyMode: ReplyMode,
}) {}

export const SessionStatus = Schema.Literals(["live", "idle", "lost", "closed"]);

export type SessionStatus = typeof SessionStatus.Type;

/**
 * Who a Session works for: a Conversation, whose replies it posts and whose
 * current Session it may be, or one of an Agent's Background Turns, which
 * posts nothing and is never any Conversation's current Session.
 */
export const SessionOwner = Schema.TaggedUnion({
  Conversation: { conversationId: ConversationId },
  Background: { agentId: AgentId },
});

export type SessionOwner = typeof SessionOwner.Type;

export class Session extends Schema.Class<Session, { readonly brand: unique symbol }>("Session")({
  id: SessionId,
  owner: SessionOwner,
  harness: HarnessName,
  profile: ProfileName,
  status: SessionStatus,
  forkedFrom: Schema.Option(SessionId),
}) {}
