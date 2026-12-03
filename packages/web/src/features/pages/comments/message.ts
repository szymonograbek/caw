import { PageId } from "@caw/plugin-web/page";
import { CommentThread, ThreadId } from "@caw/plugin-web/page-comment";
import { Schema } from "effect";
import { defineMessageUnion } from "foldkit/message";
import { ApiProblem } from "../../../runtime/api-problem.ts";

export const Message = defineMessageUnion({
  SucceededLoadThreads: { pageId: PageId, threads: Schema.Array(CommentThread) },
  FailedLoadThreads: { pageId: PageId, problem: ApiProblem },
  ClickedRetryLoadThreads: {},
  UpdatedComment: { value: Schema.String },
  SubmittedComment: {},
  ClickedCancelComment: {},
  SucceededStartThread: { thread: CommentThread },
  FailedStartThread: { pageId: PageId, problem: ApiProblem },
  UpdatedReply: { threadId: ThreadId, value: Schema.String },
  SubmittedReply: { threadId: ThreadId },
  SucceededReply: { thread: CommentThread },
  FailedReply: { threadId: ThreadId, problem: ApiProblem },
  ClickedResolve: { threadId: ThreadId },
  ClickedReopen: { threadId: ThreadId },
  SucceededChangeStatus: { thread: CommentThread },
  FailedChangeStatus: { threadId: ThreadId, problem: ApiProblem },
  /** The person picked a thread in the comments beside the Page. */
  ClickedThread: { threadId: ThreadId },
  CompletedFocusThread: {},
  CompletedFocusComposer: {},
  ToggledResolved: { isOpen: Schema.Boolean },
  /** Caw said a thread on the Page changed. */
  ChangedComments: {},
});

export type Message = typeof Message.Type;
