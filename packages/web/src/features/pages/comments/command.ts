import { PageId } from "@caw/plugin-web/page";
import { CommentAnchor, ThreadId } from "@caw/plugin-web/page-comment";
import { Effect, Schema } from "effect";
import { Command, Dom } from "foldkit";
import { CawApi } from "../../../runtime/caw-api.ts";
import { Message } from "./message.ts";

/** The element id of a thread in the comments, which focusing it scrolls to. */
export const threadElementId = (threadId: ThreadId) => `comment-thread-${threadId}`;

/** The element id of the new comment's text field. */
export const composerFieldId = "comment-composer";

/** Scrolls `id` into view once it is on screen, then moves the focus to it. */
const focusAfterPaint = (id: string) =>
  Effect.suspend(() => {
    const selector = `#${CSS.escape(id)}`;

    return Dom.scrollIntoViewAfterPaint(selector, { block: "nearest" }).pipe(
      Effect.andThen(Dom.focus(selector, { preventScroll: true, makeFocusable: true })),
    );
  });

export const LoadThreads = Command.define("LoadThreads", {
  args: { pageId: PageId },
  messages: [Message.SucceededLoadThreads, Message.FailedLoadThreads],
  execute: ({ pageId }) =>
    Effect.gen(function* () {
      const api = yield* CawApi;
      const threads = yield* api.threads(pageId);

      return Message.SucceededLoadThreads({ pageId, threads });
    }).pipe(
      Effect.catchTag("ApiError", ({ problem }) =>
        Effect.succeed(Message.FailedLoadThreads({ pageId, problem })),
      ),
    ),
});

export const StartThread = Command.define("StartThread", {
  args: { pageId: PageId, anchor: CommentAnchor, text: Schema.NonEmptyString },
  messages: [Message.SucceededStartThread, Message.FailedStartThread],
  execute: ({ pageId, anchor, text }) =>
    Effect.gen(function* () {
      const api = yield* CawApi;
      const thread = yield* api.startThread(pageId, { anchor, text });

      return Message.SucceededStartThread({ thread });
    }).pipe(
      Effect.catchTag("ApiError", ({ problem }) =>
        Effect.succeed(Message.FailedStartThread({ pageId, problem })),
      ),
    ),
});

export const SendReply = Command.define("SendReply", {
  args: { threadId: ThreadId, text: Schema.NonEmptyString },
  messages: [Message.SucceededReply, Message.FailedReply],
  execute: ({ threadId, text }) =>
    Effect.gen(function* () {
      const api = yield* CawApi;
      const thread = yield* api.reply(threadId, { text });

      return Message.SucceededReply({ thread });
    }).pipe(
      Effect.catchTag("ApiError", ({ problem }) =>
        Effect.succeed(Message.FailedReply({ threadId, problem })),
      ),
    ),
});

export const ResolveThread = Command.define("ResolveThread", {
  args: { threadId: ThreadId },
  messages: [Message.SucceededChangeStatus, Message.FailedChangeStatus],
  execute: ({ threadId }) =>
    Effect.gen(function* () {
      const api = yield* CawApi;
      const thread = yield* api.resolveThread(threadId);

      return Message.SucceededChangeStatus({ thread });
    }).pipe(
      Effect.catchTag("ApiError", ({ problem }) =>
        Effect.succeed(Message.FailedChangeStatus({ threadId, problem })),
      ),
    ),
});

export const ReopenThread = Command.define("ReopenThread", {
  args: { threadId: ThreadId },
  messages: [Message.SucceededChangeStatus, Message.FailedChangeStatus],
  execute: ({ threadId }) =>
    Effect.gen(function* () {
      const api = yield* CawApi;
      const thread = yield* api.reopenThread(threadId);

      return Message.SucceededChangeStatus({ thread });
    }).pipe(
      Effect.catchTag("ApiError", ({ problem }) =>
        Effect.succeed(Message.FailedChangeStatus({ threadId, problem })),
      ),
    ),
});

/** Brings a thread into view in the comments and focuses it. */
export const FocusThread = Command.define("FocusThread", {
  args: { threadId: ThreadId },
  messages: [Message.CompletedFocusThread],
  execute: ({ threadId }) =>
    focusAfterPaint(threadElementId(threadId)).pipe(
      Effect.as(Message.CompletedFocusThread()),
      // The thread may have gone before the frame painted; there is nothing to focus then.
      Effect.catchTag("ElementNotFound", () => Effect.succeed(Message.CompletedFocusThread())),
    ),
});

/** Brings the new comment's text field into view and focuses it, so the person can type. */
export const FocusComposer = Command.define("FocusComposer", {
  messages: [Message.CompletedFocusComposer],
  execute: focusAfterPaint(composerFieldId).pipe(
    Effect.as(Message.CompletedFocusComposer()),
    Effect.catchTag("ElementNotFound", () => Effect.succeed(Message.CompletedFocusComposer())),
  ),
});
