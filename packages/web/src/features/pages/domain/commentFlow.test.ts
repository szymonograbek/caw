import { CommentAnchor, ThreadId } from "@caw/plugin-web/page-comment";
import { assert, describe, it } from "@effect/vitest";
import { Match, Option, Predicate, Schema, String } from "effect";
import { ApiProblem } from "#domain/apiProblem";
import type { ReplyDraft } from "./commentDrafts.ts";
import { NewComment, Send, StatusChange, withReply, withStatusChange } from "./commentDrafts.ts";
import {
  cancelledComment,
  editedComment,
  editedReply,
  failedReply,
  failedStatusChange,
  failedThread,
  requestedComment,
  startedStatusChange,
  startedThread,
  submittedComment,
  submittedReply,
} from "./commentFlow.ts";

const Thread = Schema.Literals(["thread-1", "thread-2"]);

const Event = Schema.Union([
  Schema.TaggedStruct("Selected", { anchor: CommentAnchor }),
  Schema.TaggedStruct("Typed", { value: Schema.String }),
  Schema.TaggedStruct("Submitted", {}),
  Schema.TaggedStruct("Cancelled", {}),
  Schema.TaggedStruct("Started", {}),
  Schema.TaggedStruct("StartFailed", { problem: ApiProblem }),
  Schema.TaggedStruct("TypedReply", { thread: Thread, value: Schema.String }),
  Schema.TaggedStruct("SubmittedReply", { thread: Thread }),
  Schema.TaggedStruct("Replied", { thread: Thread }),
  Schema.TaggedStruct("ReplyFailed", { thread: Thread, problem: ApiProblem }),
  Schema.TaggedStruct("Resolved", { thread: Thread }),
  Schema.TaggedStruct("Reopened", { thread: Thread }),
  Schema.TaggedStruct("StatusChanged", { thread: Thread }),
  Schema.TaggedStruct("StatusFailed", { thread: Thread, problem: ApiProblem }),
]);

type Event = typeof Event.Type;

const Events = Schema.Array(Event).check(Schema.isMinLength(20), Schema.isMaxLength(80));

interface Comments {
  readonly newComment: NewComment;
  readonly replies: ReadonlyArray<ReplyDraft>;
  readonly statusChanges: ReadonlyArray<StatusChange>;
}

const start: Comments = { newComment: NewComment.Closed(), replies: [], statusChanges: [] };

const orSame = <A>(maybe: Option.Option<A>, same: A): A => Option.getOrElse(maybe, () => same);

const step = (comments: Comments, event: Event): Comments => {
  const { newComment, replies, statusChanges } = comments;

  return Match.value(event).pipe(
    Match.tagsExhaustive({
      Selected: ({ anchor }) => ({
        ...comments,
        newComment: orSame(requestedComment(newComment, anchor), newComment),
      }),
      Typed: ({ value }) => ({
        ...comments,
        newComment: orSame(editedComment(newComment, value), newComment),
      }),
      Submitted: () => ({
        ...comments,
        newComment: Option.match(submittedComment(newComment), {
          onNone: () => newComment,
          onSome: ({ next }) => next,
        }),
      }),
      Cancelled: () => ({
        ...comments,
        newComment: orSame(cancelledComment(newComment), newComment),
      }),
      Started: () => ({ ...comments, newComment: orSame(startedThread(newComment), newComment) }),
      StartFailed: ({ problem }) => ({
        ...comments,
        newComment: orSame(failedThread(newComment, problem), newComment),
      }),
      TypedReply: ({ thread, value }) => ({
        ...comments,
        replies: orSame(editedReply(replies, ThreadId.make(thread), value), replies),
      }),
      SubmittedReply: ({ thread }) => ({
        ...comments,
        replies: Option.match(submittedReply(replies, ThreadId.make(thread)), {
          onNone: () => replies,
          onSome: ({ next }) => next,
        }),
      }),
      Replied: ({ thread }) => ({
        ...comments,
        replies: withReply(replies, ThreadId.make(thread), Option.none()),
      }),
      ReplyFailed: ({ thread, problem }) => ({
        ...comments,
        replies: orSame(failedReply(replies, ThreadId.make(thread), problem), replies),
      }),
      Resolved: ({ thread }) => ({
        ...comments,
        statusChanges: orSame(
          startedStatusChange(
            statusChanges,
            StatusChange.Resolving({ threadId: ThreadId.make(thread) }),
          ),
          statusChanges,
        ),
      }),
      Reopened: ({ thread }) => ({
        ...comments,
        statusChanges: orSame(
          startedStatusChange(
            statusChanges,
            StatusChange.Reopening({ threadId: ThreadId.make(thread) }),
          ),
          statusChanges,
        ),
      }),
      StatusChanged: ({ thread }) => ({
        ...comments,
        statusChanges: withStatusChange(statusChanges, ThreadId.make(thread), Option.none()),
      }),
      StatusFailed: ({ thread, problem }) => ({
        ...comments,
        statusChanges: orSame(
          failedStatusChange(statusChanges, ThreadId.make(thread), problem),
          statusChanges,
        ),
      }),
    }),
  );
};

const commentText = (newComment: NewComment): Option.Option<string> =>
  NewComment.match(newComment, {
    Closed: () => Option.none(),
    Open: ({ text }) => Option.some(text),
  });

const isTypingComment = Predicate.isTagged("Typed");

const hasText = (text: string) => !String.isEmpty(String.trim(text));

const runs = { arbitrary: { seed: 20261203, runs: 1000 } };

describe("a Page's comments", () => {
  it.prop(
    "nothing is ever sent without text, and each thread has at most one reply and one change",
    { events: Events },
    ({ events }) => {
      events.reduce<Comments>((comments, event) => {
        const next = step(comments, event);

        if (NewComment.guards.Open(next.newComment) && Send.guards.Sending(next.newComment.send)) {
          assert.isTrue(hasText(next.newComment.text));
        }

        next.replies
          .filter((reply) => Send.guards.Sending(reply.send))
          .forEach((reply) => assert.isTrue(hasText(reply.text)));

        const replied = next.replies.map((reply) => reply.threadId);
        const changing = next.statusChanges.map((change) => change.threadId);

        assert.strictEqual(new Set(replied).size, replied.length);
        assert.strictEqual(new Set(changing).size, changing.length);

        return next;
      }, start);
    },
    runs,
  );

  it.prop(
    "a comment being written changes only by the person's typing, until it is sent or closed",
    { events: Events },
    ({ events }) => {
      events.reduce<Comments>((comments, event) => {
        const next = step(comments, event);
        const before = commentText(comments.newComment);
        const after = commentText(next.newComment);

        if (Option.isSome(before) && Option.isSome(after) && !isTypingComment(event)) {
          assert.strictEqual(after.value, before.value);
        }

        return next;
      }, start);
    },
    runs,
  );
});
