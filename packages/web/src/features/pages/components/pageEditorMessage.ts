import { Page, PageId } from "@caw/plugin-web/page";
import { CommentAnchor, CommentThread, ThreadId } from "@caw/plugin-web/page-comment";
import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { ApiProblem } from "#domain/apiProblem";

export const PageEditorMessage = UiSchema.TaggedEnum({
  ClickedRetryLoad: {},
  ChangedMarkdown: { markdown: Schema.String },
  ElapsedSaveDelay: {},
  SucceededSavePage: { page: Page },
  FailedSavePage: { problem: ApiProblem },
  ClickedRetrySave: {},
  ClickedAddSubpage: {},
  RequestedComment: { anchor: CommentAnchor },
  ClickedHighlight: { threadId: ThreadId },
  PlacedHighlights: { detached: Schema.Array(ThreadId) },
  ClickedRetryLoadThreads: {},
  UpdatedComment: { value: Schema.String },
  SubmittedComment: {},
  ClickedCancelComment: {},
  SucceededStartThread: { thread: CommentThread },
  FailedStartThread: { problem: ApiProblem },
  UpdatedReply: { threadId: ThreadId, value: Schema.String },
  SubmittedReply: { threadId: ThreadId },
  SucceededReply: { thread: CommentThread },
  FailedReply: { threadId: ThreadId, problem: ApiProblem },
  ClickedResolve: { threadId: ThreadId },
  ClickedReopen: { threadId: ThreadId },
  SucceededChangeStatus: { thread: CommentThread },
  FailedChangeStatus: { threadId: ThreadId, problem: ApiProblem },
  ClickedThread: { threadId: ThreadId },
  ToggledResolved: { isOpen: Schema.Boolean },
});

export type PageEditorMessage = typeof PageEditorMessage.Type;

export const PageEditorEvents = UiSchema.TaggedEnum({
  RequestedSubpage: { parentId: PageId },
});
