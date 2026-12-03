import { WebMessage } from "@caw/plugin-web/web-message";
import { Schema } from "effect";
import { defineMessageUnion } from "foldkit/message";
import { ApiProblem } from "../../runtime/api-problem.ts";

export const Message = defineMessageUnion({
  SucceededLoadHistory: { messages: Schema.Array(WebMessage) },
  FailedLoadHistory: { problem: ApiProblem },
  ElapsedLoadingGrace: {},
  ClickedRetryLoad: {},
  UpdatedDraft: { value: Schema.String },
  SubmittedDraft: {},
  SucceededPostMessage: { message: WebMessage },
  FailedPostMessage: { text: Schema.String, problem: ApiProblem },
  ConnectedStream: {},
  LostStream: {},
  ReceivedMessage: { message: WebMessage },
  StartedTyping: {},
  StoppedTyping: {},
  ReceivedToolCall: { id: Schema.String, name: Schema.String },
  SucceededCatchUp: { messages: Schema.Array(WebMessage) },
  FailedCatchUp: { problem: ApiProblem },
  ClickedStop: {},
  ClickedNewSession: {},
  SucceededSessionCommand: { text: Schema.String },
  FailedSessionCommand: { problem: ApiProblem },
  ClickedDismissNotice: {},
  ClickedClose: {},
  CompletedScrollToNewest: {},
});

export type Message = typeof Message.Type;

/** The chat asks its parent to close it, when it shows as a sheet over another page. */
export const OutMessage = defineMessageUnion({
  RequestedClose: {},
});

export type OutMessage = typeof OutMessage.Type;
