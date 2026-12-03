import { CommentAnchor, ThreadId } from "@caw/plugin-web/page-comment";
import { assert, it } from "@effect/vitest";
import { Match, Predicate, Schema, String } from "effect";
import { describe } from "vitest";
import { ApiProblem } from "../../../runtime/api-problem.ts";
import { pageId } from "../page-fixture.ts";
import { thread } from "./comment-fixture.ts";
import { Message } from "./message.ts";
import type { Model } from "./model.ts";
import { Composer, Send } from "./model.ts";
import { changed, init, requestedComment, update } from "./update.ts";

/** Two threads, so drafts and changes of one can be told from the other's. */
const Thread = Schema.Literals(["thread-1", "thread-2"]);

/**
 * What can happen to a Page's comments, in any order: the person selects
 * text, types, sends, cancels, replies, resolves and reopens, while Caw
 * answers each request, or announces changes, whenever it likes.
 */
const Event = Schema.Union([
  Schema.TaggedStruct("Selected", { anchor: CommentAnchor }),
  Schema.TaggedStruct("Typed", { value: Schema.String }),
  Schema.TaggedStruct("Submitted", {}),
  Schema.TaggedStruct("Cancelled", {}),
  Schema.TaggedStruct("Started", { thread: Thread }),
  Schema.TaggedStruct("StartFailed", { problem: ApiProblem }),
  Schema.TaggedStruct("TypedReply", { thread: Thread, value: Schema.String }),
  Schema.TaggedStruct("SubmittedReply", { thread: Thread }),
  Schema.TaggedStruct("Replied", { thread: Thread }),
  Schema.TaggedStruct("ReplyFailed", { thread: Thread, problem: ApiProblem }),
  Schema.TaggedStruct("Resolved", { thread: Thread }),
  Schema.TaggedStruct("Reopened", { thread: Thread }),
  Schema.TaggedStruct("StatusChanged", { thread: Thread }),
  Schema.TaggedStruct("StatusFailed", { thread: Thread, problem: ApiProblem }),
  Schema.TaggedStruct("Loaded", {}),
  Schema.TaggedStruct("LoadFailed", { problem: ApiProblem }),
  Schema.TaggedStruct("Changed", {}),
]);

type Event = typeof Event.Type;

const Events = Schema.Array(Event).check(Schema.isMinLength(20), Schema.isMaxLength(80));

const threadOf = (id: string) => thread({ id: ThreadId.make(id) });

const step = (model: Model, event: Event): Model =>
  Match.value(event).pipe(
    Match.tagsExhaustive({
      Selected: ({ anchor }) => requestedComment(anchor)(model).model,
      Typed: ({ value }) => update(model, Message.UpdatedComment({ value })).model,
      Submitted: () => update(model, Message.SubmittedComment()).model,
      Cancelled: () => update(model, Message.ClickedCancelComment()).model,
      Started: ({ thread: id }) =>
        update(model, Message.SucceededStartThread({ thread: threadOf(id) })).model,
      StartFailed: ({ problem }) =>
        update(model, Message.FailedStartThread({ pageId, problem })).model,
      TypedReply: ({ thread: id, value }) =>
        update(model, Message.UpdatedReply({ threadId: ThreadId.make(id), value })).model,
      SubmittedReply: ({ thread: id }) =>
        update(model, Message.SubmittedReply({ threadId: ThreadId.make(id) })).model,
      Replied: ({ thread: id }) =>
        update(model, Message.SucceededReply({ thread: threadOf(id) })).model,
      ReplyFailed: ({ thread: id, problem }) =>
        update(model, Message.FailedReply({ threadId: ThreadId.make(id), problem })).model,
      Resolved: ({ thread: id }) =>
        update(model, Message.ClickedResolve({ threadId: ThreadId.make(id) })).model,
      Reopened: ({ thread: id }) =>
        update(model, Message.ClickedReopen({ threadId: ThreadId.make(id) })).model,
      StatusChanged: ({ thread: id }) =>
        update(model, Message.SucceededChangeStatus({ thread: threadOf(id) })).model,
      StatusFailed: ({ thread: id, problem }) =>
        update(model, Message.FailedChangeStatus({ threadId: ThreadId.make(id), problem })).model,
      Loaded: () =>
        update(model, Message.SucceededLoadThreads({ pageId, threads: [threadOf("thread-1")] }))
          .model,
      LoadFailed: ({ problem }) =>
        update(model, Message.FailedLoadThreads({ pageId, problem })).model,
      Changed: () => changed(model).model,
    }),
  );

/** The text in the composer, while it is open. */
const composerText = (model: Model): string | undefined =>
  Composer.match(model.composer, {
    Closed: () => undefined,
    Open: ({ text }) => text,
  });

const isTypingComment = Predicate.isTagged("Typed");

const runs = { arbitrary: { seed: 20261203, runs: 1000 } };

describe("a Page's comments", () => {
  it.prop(
    "nothing is ever sent without text, and each thread has at most one reply and one change",
    { events: Events },
    ({ events }) => {
      events.reduce<Model>((comments, event) => {
        const next = step(comments, event);

        if (Composer.guards.Open(next.composer) && Send.guards.Sending(next.composer.send)) {
          assert.isFalse(String.isEmpty(String.trim(next.composer.text)));
        }

        for (const reply of next.replies) {
          if (Send.guards.Sending(reply.send)) {
            assert.isFalse(String.isEmpty(String.trim(reply.text)));
          }
        }

        const replied = next.replies.map((reply) => reply.threadId);
        const changing = next.statusChanges.map((change) => change.threadId);

        assert.strictEqual(new Set(replied).size, replied.length);
        assert.strictEqual(new Set(changing).size, changing.length);

        return next;
      }, init(pageId).model);
    },
    runs,
  );

  it.prop(
    "a comment being written changes only by the person's typing, until it is sent or closed",
    { events: Events },
    ({ events }) => {
      events.reduce<Model>((comments, event) => {
        const next = step(comments, event);
        const before = composerText(comments);
        const after = composerText(next);

        if (before !== undefined && after !== undefined && !isTypingComment(event)) {
          assert.strictEqual(after, before);
        }

        return next;
      }, init(pageId).model);
    },
    runs,
  );
});
