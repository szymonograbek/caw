import { WebMessage } from "@caw/plugin-web/web-message";
import { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { Schema } from "effect";
import { defineTaggedUnion } from "foldkit/schema";
import { ApiProblem } from "../../runtime/api-problem.ts";

export const ToolCall = Schema.Struct({ id: Schema.String, name: Schema.String });

export type ToolCall = typeof ToolCall.Type;

/** Whether the agent is taking a Turn, and the tools it has called in it so far. */
export const Turn = defineTaggedUnion({
  Idle: {},
  Working: { toolCalls: Schema.Array(ToolCall) },
});

export type Turn = typeof Turn.Type;

/** The live stream of the Agent's chat. */
export const Connection = defineTaggedUnion({
  Connecting: {},
  Live: {},
  Lost: {},
});

export type Connection = typeof Connection.Type;

/** The person's message on its way to the web Channel. */
export const Outbox = defineTaggedUnion({
  Empty: {},
  Posting: { text: Schema.String },
});

export type Outbox = typeof Outbox.Type;

export const SessionCommand = Schema.Literals(["new", "stop"]);

export type SessionCommand = typeof SessionCommand.Type;

/** A `/new` or `/stop` in flight. */
export const SessionRequest = defineTaggedUnion({
  None: {},
  Running: { command: SessionCommand },
});

export type SessionRequest = typeof SessionRequest.Type;

/** What the notice above the composer says. */
export const Notice = defineTaggedUnion({
  Answered: { text: Schema.String },
  PostFailed: { problem: ApiProblem },
  CommandFailed: { problem: ApiProblem },
});

export type Notice = typeof Notice.Type;

/** The chat once its history has loaded. */
export const Conversation = Schema.Struct({
  messages: Schema.Array(WebMessage),
  draft: Schema.String,
  outbox: Outbox,
  turn: Turn,
  connection: Connection,
  sessionRequest: SessionRequest,
  maybeNotice: Schema.Option(Notice),
});

export type Conversation = typeof Conversation.Type;

/**
 * `Opening` while the history is on its way but has not yet kept the person
 * waiting, so a quick load shows no placeholder; `Loading` once it has.
 */
export const Page = defineTaggedUnion({
  Opening: {},
  Loading: {},
  Failed: { problem: ApiProblem },
  Open: { conversation: Conversation },
});

export type Page = typeof Page.Type;

/**
 * One Agent's web chat. `initialDraft` is text handed to the chat before its
 * history arrived; the composer starts with it.
 */
export const Model = Schema.Struct({ agentId: AgentId, initialDraft: Schema.String, page: Page });

export type Model = typeof Model.Type;
