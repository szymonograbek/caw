import { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { CrowGround } from "#components/Crow";
import { ApiProblem } from "#domain/apiProblem";
import { LocaleSchema } from "../../../i18n/localePrefix.ts";

export const ChatPlacement = UiSchema.TaggedEnum({
  Full: {},
  Sheet: { fullHref: Schema.String },
});

export type ChatPlacement = typeof ChatPlacement.Type;

export const SessionCommand = Schema.Literals(["new", "stop"]);

export const Outbox = UiSchema.TaggedEnum({
  Empty: {},
  Posting: { text: Schema.String },
});

export const SessionRequest = UiSchema.TaggedEnum({
  None: {},
  Running: { command: SessionCommand },
});

export const ChatNotice = UiSchema.TaggedEnum({
  Answered: { text: Schema.String },
  PostFailed: { problem: ApiProblem },
  CommandFailed: { problem: ApiProblem },
});

export type ChatNotice = typeof ChatNotice.Type;

export const ChatProps = Schema.Struct({
  locale: LocaleSchema,
  agentId: AgentId,
  agentName: Schema.String,
  maybeDescription: Schema.Option(Schema.String),
  ground: CrowGround,
  placement: ChatPlacement,
  initialDraft: Schema.String,
});

export type ChatProps = typeof ChatProps.Type;

export const ChatModel = Schema.Struct({
  shown: ChatProps,
  draft: Schema.String,
  outbox: Outbox,
  sessionRequest: SessionRequest,
  maybeNotice: Schema.Option(ChatNotice),
});

export type ChatModel = typeof ChatModel.Type;

export const ChatMessage = UiSchema.TaggedEnum({
  UpdatedDraft: { value: Schema.String },
  SubmittedDraft: {},
  SucceededPostMessage: { agentId: AgentId },
  FailedPostMessage: { agentId: AgentId, text: Schema.String, problem: ApiProblem },
  ClickedStop: {},
  ClickedNewSession: {},
  SucceededSessionCommand: { agentId: AgentId, text: Schema.String },
  FailedSessionCommand: { agentId: AgentId, problem: ApiProblem },
  ClickedDismissNotice: {},
  ClickedClose: {},
  ClickedRetryLoad: {},
  ChangedTranscript: {},
});

export type ChatMessage = typeof ChatMessage.Type;

export const ChatEvents = UiSchema.TaggedEnum({
  RequestedClose: {},
});
