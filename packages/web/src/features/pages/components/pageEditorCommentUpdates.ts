import type { CommentThread, ThreadId } from "@caw/plugin-web/page-comment";
import { Option } from "effect";
import { loadedValue, loadStateOf } from "#domain/loadState";
import { StatusChange, withReply, withStatusChange } from "../domain/commentDrafts.ts";
import {
  editedReply,
  failedReply,
  failedStatusChange,
  startedStatusChange,
  submittedReply,
} from "../domain/commentFlow.ts";
import {
  closedPanel,
  editedComment,
  elapsedHoverDelay,
  elapsedPeekGrace,
  engagedPeek,
  enteredPanel,
  failedThread,
  hoveredHighlight,
  leftHighlight,
  leftPanel,
  pickedThread,
  requestedComment,
  resolvedThread,
  startedThread,
  submittedComment,
  toggledAllThreads,
  toggledResolved,
  wentBackToAllThreads,
} from "../domain/commentPanel.ts";
import { isOpen } from "../domain/commentThreads.ts";
import { savedPageId } from "../domain/editorPage.ts";
import {
  focusNewComment,
  focusThread,
  ReloadCommentThreads,
  reopenThread,
  resolveThread,
  sendReply,
  startThread,
} from "./pageEditorCommands.ts";
import { PageEditorDef } from "./pageEditorDef.ts";

const openThreadIds = (
  threads: Parameters<typeof loadStateOf<ReadonlyArray<CommentThread>>>[0],
): ReadonlyArray<ThreadId> =>
  Option.match(loadedValue(loadStateOf(threads)), {
    onNone: () => [],
    onSome: (loaded) => loaded.filter(isOpen).map((thread) => thread.id),
  });

/** How the editor handles its comments: the panel beside the text, new threads, replies and resolving. */
export const commentUpdates = {
  // A draft has no comments yet: they need a saved Page.
  RequestedComment: PageEditorDef.update("RequestedComment", ($, { anchor }) =>
    Option.match(
      Option.flatMap(savedPageId($.model.page), () => requestedComment($.model.panel, anchor)),
      {
        onNone: () => $.model,
        onSome: (panel) => $.evolve({ panel }).run(...focusNewComment),
      },
    ),
  ),
  ClickedHighlight: PageEditorDef.update("ClickedHighlight", ($, { threadId }) => {
    const panel = pickedThread($.model.panel, threadId, openThreadIds($.queries.threads));

    return panel === $.model.panel ? $.model : $.evolve({ panel }).run(...focusThread(threadId));
  }),
  HoveredHighlight: PageEditorDef.update("HoveredHighlight", ($, { threadId }) =>
    $.evolve({
      panel: hoveredHighlight($.model.panel, threadId, openThreadIds($.queries.threads)),
    }),
  ),
  LeftHighlight: PageEditorDef.update("LeftHighlight", ($, { threadId }) =>
    $.evolve({ panel: leftHighlight($.model.panel, threadId) }),
  ),
  ElapsedHoverDelay: PageEditorDef.update("ElapsedHoverDelay", ($) =>
    $.evolve({ panel: elapsedHoverDelay($.model.panel) }),
  ),
  ElapsedPeekGrace: PageEditorDef.update("ElapsedPeekGrace", ($) =>
    $.evolve({ panel: elapsedPeekGrace($.model.panel) }),
  ),
  EnteredPanel: PageEditorDef.update("EnteredPanel", ($) =>
    $.evolve({ panel: enteredPanel($.model.panel) }),
  ),
  LeftPanel: PageEditorDef.update("LeftPanel", ($) =>
    $.evolve({ panel: leftPanel($.model.panel) }),
  ),
  EngagedPanel: PageEditorDef.update("EngagedPanel", ($) =>
    $.evolve({ panel: engagedPeek($.model.panel) }),
  ),
  ClickedComments: PageEditorDef.update("ClickedComments", ($) =>
    $.evolve({ panel: toggledAllThreads($.model.panel) }),
  ),
  ClickedAllComments: PageEditorDef.update("ClickedAllComments", ($) =>
    $.evolve({ panel: wentBackToAllThreads($.model.panel) }),
  ),
  ClickedClosePanel: PageEditorDef.update("ClickedClosePanel", ($) =>
    $.evolve({ panel: closedPanel($.model.panel) }),
  ),
  PressedEscape: PageEditorDef.update("PressedEscape", ($) =>
    $.evolve({ panel: closedPanel($.model.panel) }),
  ),
  PlacedHighlights: PageEditorDef.update("PlacedHighlights", ($, { detached }) =>
    $.evolve({ detached }),
  ),
  ClickedRetryLoadThreads: PageEditorDef.update("ClickedRetryLoadThreads", ($) =>
    Option.match(savedPageId($.model.page), {
      onNone: () => $.model,
      onSome: (pageId) => $.run(ReloadCommentThreads.make({ pageId })),
    }),
  ),
  UpdatedComment: PageEditorDef.update("UpdatedComment", ($, { value }) =>
    Option.match(editedComment($.model.panel, value), {
      onNone: () => $.model,
      onSome: (panel) => $.evolve({ panel }),
    }),
  ),
  SubmittedComment: PageEditorDef.update("SubmittedComment", ($) =>
    Option.match(
      Option.all({ pageId: savedPageId($.model.page), sent: submittedComment($.model.panel) }),
      {
        onNone: () => $.model,
        onSome: ({ pageId, sent: { next, anchor, text } }) =>
          $.evolve({ panel: next }).run(startThread(pageId, anchor, text)),
      },
    ),
  ),
  SucceededStartThread: PageEditorDef.update("SucceededStartThread", ($, { thread }) =>
    Option.match(startedThread($.model.panel, thread.id), {
      onNone: () => $.model,
      onSome: (panel) => $.evolve({ panel }),
    }),
  ),
  FailedStartThread: PageEditorDef.update("FailedStartThread", ($, { problem }) =>
    Option.match(failedThread($.model.panel, problem), {
      onNone: () => $.model,
      onSome: (panel) => $.evolve({ panel }),
    }),
  ),
  UpdatedReply: PageEditorDef.update("UpdatedReply", ($, { threadId, value }) =>
    Option.match(editedReply($.model.replies, threadId, value), {
      onNone: () => $.model,
      onSome: (replies) => $.evolve({ replies }),
    }),
  ),
  SubmittedReply: PageEditorDef.update("SubmittedReply", ($, { threadId }) =>
    Option.match(
      Option.all({
        pageId: savedPageId($.model.page),
        sent: submittedReply($.model.replies, threadId),
      }),
      {
        onNone: () => $.model,
        onSome: ({ pageId, sent: { next, text } }) =>
          $.evolve({ replies: next }).run(sendReply(pageId, threadId, text)),
      },
    ),
  ),
  SucceededReply: PageEditorDef.update("SucceededReply", ($, { thread }) =>
    $.evolve({ replies: (replies) => withReply(replies, thread.id, Option.none()) }),
  ),
  FailedReply: PageEditorDef.update("FailedReply", ($, { threadId, problem }) =>
    Option.match(failedReply($.model.replies, threadId, problem), {
      onNone: () => $.model,
      onSome: (replies) => $.evolve({ replies }),
    }),
  ),
  ClickedResolve: PageEditorDef.update("ClickedResolve", ($, { threadId }) =>
    Option.match(
      Option.all({
        pageId: savedPageId($.model.page),
        statusChanges: startedStatusChange(
          $.model.statusChanges,
          StatusChange.Resolving({ threadId }),
        ),
      }),
      {
        onNone: () => $.model,
        onSome: ({ pageId, statusChanges }) =>
          $.evolve({ statusChanges }).run(resolveThread(pageId, threadId)),
      },
    ),
  ),
  ClickedReopen: PageEditorDef.update("ClickedReopen", ($, { threadId }) =>
    Option.match(
      Option.all({
        pageId: savedPageId($.model.page),
        statusChanges: startedStatusChange(
          $.model.statusChanges,
          StatusChange.Reopening({ threadId }),
        ),
      }),
      {
        onNone: () => $.model,
        onSome: ({ pageId, statusChanges }) =>
          $.evolve({ statusChanges }).run(reopenThread(pageId, threadId)),
      },
    ),
  ),
  SucceededChangeStatus: PageEditorDef.update("SucceededChangeStatus", ($, { thread }) =>
    $.evolve({
      statusChanges: (changes) => withStatusChange(changes, thread.id, Option.none()),
      panel: (panel) => (isOpen(thread) ? panel : resolvedThread(panel, thread.id)),
    }),
  ),
  FailedChangeStatus: PageEditorDef.update("FailedChangeStatus", ($, { threadId, problem }) =>
    Option.match(failedStatusChange($.model.statusChanges, threadId, problem), {
      onNone: () => $.model,
      onSome: (statusChanges) => $.evolve({ statusChanges }),
    }),
  ),
  ClickedThread: PageEditorDef.update("ClickedThread", ($, { threadId }) => {
    const panel = pickedThread($.model.panel, threadId, openThreadIds($.queries.threads));

    return panel === $.model.panel ? $.model : $.evolve({ panel }).run(...focusThread(threadId));
  }),
  ToggledResolved: PageEditorDef.update("ToggledResolved", ($, { isOpen: isExpanded }) =>
    $.evolve({
      panel: toggledResolved($.model.panel, isExpanded ? "Expanded" : "Collapsed"),
    }),
  ),
};
