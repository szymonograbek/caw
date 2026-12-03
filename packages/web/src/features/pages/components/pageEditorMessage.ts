import { Page, PageId } from "@caw/plugin-web/page";
import { CommentAnchor, CommentThread, ThreadId } from "@caw/plugin-web/page-comment";
import { Schema } from "effect";
import { Router, UiSchema } from "effect/ui";
import { ApiProblem } from "#domain/apiProblem";

export const PageEditorMessage = UiSchema.TaggedEnum({
  ClickedRetryLoad: {},
  SucceededFindDraftPage: { maybePage: Schema.Option(Page) },
  FailedFindDraftPage: { problem: ApiProblem },
  ChangedMarkdown: { markdown: Schema.String },
  LeftTitle: {},
  RequestedLeave: { attempt: Router.Attempt },
  SucceededCreatePage: { page: Page },
  FailedCreatePage: { problem: ApiProblem },
  ClickedRetryCreate: {},
  ElapsedSaveDelay: {},
  SucceededSavePage: { page: Page },
  FailedSavePage: { problem: ApiProblem },
  ClickedRetrySave: {},
  RequestedComment: { anchor: CommentAnchor },
  ClickedHighlight: { threadId: ThreadId },
  HoveredHighlight: { threadId: ThreadId },
  LeftHighlight: { threadId: ThreadId },
  ElapsedHoverDelay: {},
  ElapsedPeekGrace: {},
  EnteredPanel: {},
  LeftPanel: {},
  EngagedPanel: {},
  ClickedComments: {},
  ClickedAllComments: {},
  ClickedClosePanel: {},
  PressedEscape: {},
  PlacedHighlights: { detached: Schema.Array(ThreadId) },
  ClickedRetryLoadThreads: {},
  UpdatedComment: { value: Schema.String },
  SubmittedComment: {},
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

/**
 * What the editor tells its page: a draft became the Page `pageId`. `maybeLeaving` is the
 * navigation away that waited for it, to carry on with once the Page has its address.
 */
export const PageEditorEvents = UiSchema.TaggedEnum({
  CreatedPage: { pageId: PageId, maybeLeaving: Schema.Option(Router.Attempt) },
});
