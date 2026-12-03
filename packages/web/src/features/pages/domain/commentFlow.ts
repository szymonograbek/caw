import type { CommentAnchor, ThreadId } from "@caw/plugin-web/page-comment";
import { Option } from "effect";
import type { ApiProblem } from "#domain/apiProblem";
import type { ReplyDraft } from "./commentDrafts.ts";
import {
  isChanging,
  isSending,
  NewComment,
  replyOf,
  Send,
  sendableText,
  StatusChange,
  withReply,
  withStatusChange,
} from "./commentDrafts.ts";

type Open = Extract<NewComment, { readonly _tag: "Open" }>;

const openNotSending = (newComment: NewComment): Option.Option<Open> =>
  NewComment.guards.Open(newComment) && !isSending(newComment.send)
    ? Option.some(newComment)
    : Option.none();

const openSending = (newComment: NewComment): Option.Option<Open> =>
  NewComment.guards.Open(newComment) && isSending(newComment.send)
    ? Option.some(newComment)
    : Option.none();

export interface Submission<A> {
  readonly next: A;
  readonly text: string;
}

export const requestedComment = (
  newComment: NewComment,
  anchor: CommentAnchor,
): Option.Option<NewComment> =>
  NewComment.match(newComment, {
    Closed: () => Option.some(NewComment.Open({ anchor, text: "", send: Send.Writing() })),
    Open: ({ text, send }) =>
      isSending(send)
        ? Option.none()
        : Option.some(NewComment.Open({ anchor, text, send: Send.Writing() })),
  });

export const editedComment = (newComment: NewComment, value: string): Option.Option<NewComment> =>
  Option.map(openNotSending(newComment), ({ anchor }) =>
    NewComment.Open({ anchor, text: value, send: Send.Writing() }),
  );

export const submittedComment = (
  newComment: NewComment,
): Option.Option<Submission<NewComment> & { readonly anchor: CommentAnchor }> =>
  Option.flatMap(openNotSending(newComment), ({ anchor, text }) =>
    Option.map(sendableText(text), (trimmed) => ({
      next: NewComment.Open({ anchor, text, send: Send.Sending() }),
      text: trimmed,
      anchor,
    })),
  );

export const cancelledComment = (newComment: NewComment): Option.Option<NewComment> =>
  Option.map(openNotSending(newComment), () => NewComment.Closed());

export const startedThread = (newComment: NewComment): Option.Option<NewComment> =>
  Option.map(openSending(newComment), () => NewComment.Closed());

export const failedThread = (
  newComment: NewComment,
  problem: ApiProblem,
): Option.Option<NewComment> =>
  Option.map(openSending(newComment), ({ anchor, text }) =>
    NewComment.Open({ anchor, text, send: Send.Failed({ problem }) }),
  );

export const editedReply = (
  replies: ReadonlyArray<ReplyDraft>,
  threadId: ThreadId,
  value: string,
): Option.Option<ReadonlyArray<ReplyDraft>> =>
  Option.exists(replyOf(replies, threadId), (reply) => isSending(reply.send))
    ? Option.none()
    : Option.some(
        withReply(replies, threadId, Option.some({ threadId, text: value, send: Send.Writing() })),
      );

export const submittedReply = (
  replies: ReadonlyArray<ReplyDraft>,
  threadId: ThreadId,
): Option.Option<Submission<ReadonlyArray<ReplyDraft>>> =>
  replyOf(replies, threadId).pipe(
    Option.filter((reply) => !isSending(reply.send)),
    Option.flatMap((reply) =>
      Option.map(sendableText(reply.text), (trimmed) => ({
        next: withReply(replies, threadId, Option.some({ ...reply, send: Send.Sending() })),
        text: trimmed,
      })),
    ),
  );

export const failedReply = (
  replies: ReadonlyArray<ReplyDraft>,
  threadId: ThreadId,
  problem: ApiProblem,
): Option.Option<ReadonlyArray<ReplyDraft>> =>
  replyOf(replies, threadId).pipe(
    Option.filter((reply) => isSending(reply.send)),
    Option.map((reply) =>
      withReply(replies, threadId, Option.some({ ...reply, send: Send.Failed({ problem }) })),
    ),
  );

export const startedStatusChange = (
  changes: ReadonlyArray<StatusChange>,
  change: StatusChange,
): Option.Option<ReadonlyArray<StatusChange>> =>
  isChanging(changes, change.threadId)
    ? Option.none()
    : Option.some(withStatusChange(changes, change.threadId, Option.some(change)));

export const failedStatusChange = (
  changes: ReadonlyArray<StatusChange>,
  threadId: ThreadId,
  problem: ApiProblem,
): Option.Option<ReadonlyArray<StatusChange>> =>
  isChanging(changes, threadId)
    ? Option.some(
        withStatusChange(
          changes,
          threadId,
          Option.some(StatusChange.Failed({ threadId, problem })),
        ),
      )
    : Option.none();
