import { CommentAnchor, ThreadId } from "@caw/plugin-web/page-comment";
import { Array, Option, Schema, String } from "effect";
import { UiSchema } from "effect/ui";
import { ApiProblem } from "#domain/apiProblem";

export const Send = UiSchema.TaggedEnum({
  Writing: {},
  Sending: {},
  Failed: { problem: ApiProblem },
});

export type Send = typeof Send.Type;

export const NewComment = UiSchema.TaggedEnum({
  Closed: {},
  Open: { anchor: CommentAnchor, text: Schema.String, send: Send },
});

export type NewComment = typeof NewComment.Type;

export const ReplyDraft = Schema.Struct({ threadId: ThreadId, text: Schema.String, send: Send });

export type ReplyDraft = typeof ReplyDraft.Type;

export const StatusChange = UiSchema.TaggedEnum({
  Resolving: { threadId: ThreadId },
  Reopening: { threadId: ThreadId },
  Failed: { threadId: ThreadId, problem: ApiProblem },
});

export type StatusChange = typeof StatusChange.Type;

export const ResolvedList = Schema.Literals(["Collapsed", "Expanded"]);

export type ResolvedList = typeof ResolvedList.Type;

export const isSending = (send: Send): boolean => Send.guards.Sending(send);

export const sendableText = (text: string): Option.Option<string> =>
  Option.liftPredicate(String.trim(text), String.isNonEmpty);

export const replyOf = (
  replies: ReadonlyArray<ReplyDraft>,
  threadId: ThreadId,
): Option.Option<ReplyDraft> => Array.findFirst(replies, (reply) => reply.threadId === threadId);

export const withReply = (
  replies: ReadonlyArray<ReplyDraft>,
  threadId: ThreadId,
  maybeReply: Option.Option<ReplyDraft>,
): ReadonlyArray<ReplyDraft> => [
  ...replies.filter((reply) => reply.threadId !== threadId),
  ...Option.toArray(maybeReply),
];

export const statusChangeOf = (
  changes: ReadonlyArray<StatusChange>,
  threadId: ThreadId,
): Option.Option<StatusChange> =>
  Array.findFirst(changes, (change) => change.threadId === threadId);

export const withStatusChange = (
  changes: ReadonlyArray<StatusChange>,
  threadId: ThreadId,
  maybeChange: Option.Option<StatusChange>,
): ReadonlyArray<StatusChange> => [
  ...changes.filter((change) => change.threadId !== threadId),
  ...Option.toArray(maybeChange),
];

export const isChanging = (changes: ReadonlyArray<StatusChange>, threadId: ThreadId): boolean =>
  Option.exists(statusChangeOf(changes, threadId), (change) => !StatusChange.guards.Failed(change));
