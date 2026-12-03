import { ThreadId } from "@caw/plugin-web/page-comment";
import { assert, describe, it } from "@effect/vitest";
import { Match, Option, Schema, String } from "effect";
import { ApiProblem } from "#domain/apiProblem";
import type { ReplyDraft } from "./commentDrafts.ts";
import { Send, StatusChange, withReply, withStatusChange } from "./commentDrafts.ts";
import {
  editedReply,
  failedReply,
  failedStatusChange,
  startedStatusChange,
  submittedReply,
} from "./commentFlow.ts";

const Thread = Schema.Literals(["thread-1", "thread-2"]);

const Event = Schema.Union([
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
  readonly replies: ReadonlyArray<ReplyDraft>;
  readonly statusChanges: ReadonlyArray<StatusChange>;
}

const start: Comments = { replies: [], statusChanges: [] };

const orSame = <A>(maybe: Option.Option<A>, same: A): A => Option.getOrElse(maybe, () => same);

const step = (comments: Comments, event: Event): Comments => {
  const { replies, statusChanges } = comments;

  return Match.value(event).pipe(
    Match.tagsExhaustive({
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

const hasText = (text: string) => !String.isEmpty(String.trim(text));

const runs = { arbitrary: { seed: 20261203, runs: 1000 } };

describe("a Page's comments", () => {
  it.prop(
    "no reply is sent without text, and each thread has at most one reply and one change",
    { events: Events },
    ({ events }) => {
      events.reduce<Comments>((comments, event) => {
        const next = step(comments, event);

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
});
