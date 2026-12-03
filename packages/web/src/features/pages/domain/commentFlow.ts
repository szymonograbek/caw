import type { ThreadId } from "@caw/plugin-web/page-comment";
import { Option } from "effect";
import type { ApiProblem } from "#domain/apiProblem";
import type { ReplyDraft } from "./commentDrafts.ts";
import {
  isChanging,
  isSending,
  replyOf,
  Send,
  sendableText,
  StatusChange,
  withReply,
  withStatusChange,
} from "./commentDrafts.ts";

export interface Submission<A> {
  readonly next: A;
  readonly text: string;
}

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
