import type { CommentThread } from "@caw/plugin-web/page-comment";
import { ThreadId } from "@caw/plugin-web/page-comment";
import { PageId } from "@caw/plugin-web/page";
import type { AgentSummary } from "@caw/plugin-web/web-agent";
import { msg } from "@lingui/core/macro";
import { Duration, Effect, Layer, Option, Schema, Stream } from "effect";
import { Component, Subscription } from "effect/ui";
import { Html, HtmlSubscription } from "effect/ui/html";
import { GetMainAgent } from "#queries/GetMainAgent";
import { GetPage } from "#queries/GetPage";
import { ListAgents } from "#queries/ListAgents";
import { ListCommentThreads } from "#queries/ListCommentThreads";
import { ListPages } from "#queries/ListPages";
import { ScrollingPageWithRail } from "#components/PageLayout";
import type { Highlight } from "#components/pageEditor/highlights";
import { EditorReport, MarkdownEditor } from "#components/pageEditor/MarkdownEditor";
import { PageSkeleton } from "#components/Skeleton";
import { LoadState, loadedValue, loadStateOf } from "#domain/loadState";
import { i18nFor } from "../../../i18n/i18n.ts";
import { LocaleSchema } from "../../../i18n/localePrefix.ts";
import { translateWith } from "../../../i18n/translate.ts";
import { CawApi } from "../../../services/CawApi.ts";
import { ReplyDraft, StatusChange, withReply, withStatusChange } from "../domain/commentDrafts.ts";
import {
  editedReply,
  failedReply,
  failedStatusChange,
  startedStatusChange,
  submittedReply,
} from "../domain/commentFlow.ts";
import {
  closedPanel,
  CommentPanel,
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
  PinnedView,
  requestedComment,
  resolvedThread,
  shownThread,
  startedThread,
  submittedComment,
  toggledAllThreads,
  toggledResolved,
  wentBackToAllThreads,
} from "../domain/commentPanel.ts";
import { isOpen } from "../domain/commentThreads.ts";
import { isUntouched, untitled } from "../domain/newPage.ts";
import type { DraftStep } from "../domain/pageDraft.ts";
import {
  PageDraft,
  pausedTyping,
  retriedSave,
  saved,
  saveFailed,
  shownText,
  typed,
  waitingText,
} from "../domain/pageDraft.ts";
import { CommentsButton, CommentsPanel } from "./CommentsPanel.ts";
import {
  focusNewComment,
  focusThread,
  pageEditorCommandsLayer,
  ReloadCommentThreads,
  ReloadPage,
  reopenThread,
  resolveThread,
  savePage,
  sendReply,
  startThread,
} from "./pageEditorCommands.ts";
import type { PageContext } from "./PageEditorSections.ts";
import {
  FailedContent,
  PageBar,
  PathBar,
  SaveProblem,
  SubpagesView,
  WorkView,
} from "./PageEditorSections.ts";
import { PageEditorMessage } from "./pageEditorMessage.ts";

const copy = {
  loading: msg`Loading the page`,
  editorLabel: msg`Page content`,
  emptyHint: msg({
    message:
      "Write what you need. Mention an agent with @name, or leave it and {name} will find one.",
  }),
  comment: msg`Comment`,
  comments: msg`Comments on this page`,
};

const saveDelay = Duration.seconds(1);

/** How long the pointer rests on a highlight before its thread peeks. */
const hoverDelay = Duration.millis(200);

/**
 * How long a peek stays after the pointer leaves, so it can travel to the panel. A diagonal
 * path from a highlight to the top of the rail took about 300 ms in the browser, so 300 ms
 * closed the peek under the pointer.
 */
const peekGrace = Duration.millis(500);

const after = <A>(delay: Duration.Duration, message: A) =>
  Stream.fromEffect(Effect.sleep(delay).pipe(Effect.as(message)));

const mentionAgent = (agent: AgentSummary) => ({
  handle: agent.handle,
  name: agent.name,
  description: agent.description,
});

const highlightsOf = (
  threads: ReadonlyArray<CommentThread>,
  maybeShown: Option.Option<ThreadId>,
): ReadonlyArray<Highlight> =>
  threads.flatMap((thread) =>
    isOpen(thread)
      ? [
          {
            id: thread.id,
            anchor: thread.anchor,
            emphasis: Option.contains(maybeShown, thread.id) ? "Selected" : "Normal",
          },
        ]
      : [],
  );

const openThreadIds = (
  threads: Parameters<typeof loadStateOf<ReadonlyArray<CommentThread>>>[0],
): ReadonlyArray<ThreadId> =>
  Option.match(loadedValue(loadStateOf(threads)), {
    onNone: () => [],
    onSome: (loaded) => loaded.filter(isOpen).map((thread) => thread.id),
  });

const isListOpen = (panel: CommentPanel): boolean =>
  CommentPanel.guards.Pinned(panel) && PinnedView.guards.AllThreads(panel.view);

/** The waits a peek runs on, and Escape while the panel is pinned open. */
const panelSubscriptions = (panel: CommentPanel) =>
  CommentPanel.match(panel, {
    Closed: () => [],
    Hovering: ({ threadId }) => [
      Subscription.make("hoverDelay", threadId, () =>
        after(hoverDelay, PageEditorMessage.ElapsedHoverDelay()),
      ),
    ],
    Peeking: ({ threadId, pointer }) =>
      pointer === "Away"
        ? [
            Subscription.make("peekGrace", threadId, () =>
              after(peekGrace, PageEditorMessage.ElapsedPeekGrace()),
            ),
          ]
        : [],
    Pinned: () => [
      HtmlSubscription.keySequences([
        { key: "Escape", message: PageEditorMessage.PressedEscape(), whileTyping: true },
      ]),
    ],
  });

const PageEditorDef = Html.component({
  name: "PageEditor",
  props: Schema.Struct({ locale: LocaleSchema, pageId: PageId, mainAgentName: Schema.String }),
  model: Schema.Struct({
    draft: PageDraft,
    panel: CommentPanel,
    replies: Schema.Array(ReplyDraft),
    statusChanges: Schema.Array(StatusChange),
    detached: Schema.Array(ThreadId),
  }),
  message: PageEditorMessage,
  queries: {
    page: { query: GetPage, args: ({ props }) => ({ pageId: props.pageId }) },
    threads: { query: ListCommentThreads, args: ({ props }) => ({ pageId: props.pageId }) },
    pages: { query: ListPages, args: () => ({}) },
    agents: { query: ListAgents, args: () => ({}) },
    mainAgent: { query: GetMainAgent, args: () => ({}) },
  },
});

const editorMessage = (report: EditorReport): PageEditorMessage =>
  EditorReport.$match(report, {
    ChangedMarkdown: ({ markdown }) => PageEditorMessage.ChangedMarkdown({ markdown }),
    LeftTitle: () => PageEditorMessage.LeftTitle(),
    RequestedComment: ({ anchor }) => PageEditorMessage.RequestedComment({ anchor }),
    SelectedHighlight: ({ id }) =>
      PageEditorMessage.ClickedHighlight({ threadId: ThreadId.make(id) }),
    HoveredHighlight: ({ id }) =>
      PageEditorMessage.HoveredHighlight({ threadId: ThreadId.make(id) }),
    LeftHighlight: ({ id }) => PageEditorMessage.LeftHighlight({ threadId: ThreadId.make(id) }),
    PlacedHighlights: ({ missing }) =>
      PageEditorMessage.PlacedHighlights({ detached: missing.map((id) => ThreadId.make(id)) }),
  });

const saveCommands = (step: DraftStep, pageId: PageId) =>
  Option.toArray(Option.map(step.maybeSave, (edit) => savePage(pageId, edit)));

export const PageEditorNoDeps = PageEditorDef.make({
  init: () => ({
    draft: PageDraft.Synced(),
    panel: CommentPanel.Closed(),
    replies: [],
    statusChanges: [],
    detached: [],
  }),
  update: {
    ClickedRetryLoad: ($) => $.run(ReloadPage.make({ pageId: $.props.pageId })),
    ChangedMarkdown: ($, { markdown }) =>
      Option.match(loadedValue(loadStateOf($.queries.page)), {
        onNone: () => $.model,
        onSome: (page) => $.evolve({ draft: typed($.model.draft, page.content, markdown) }),
      }),
    LeftTitle: ($) => $.model,
    ElapsedSaveDelay: ($) => {
      const step = pausedTyping($.model.draft);

      return $.evolve({ draft: step.draft }).run(...saveCommands(step, $.props.pageId));
    },
    SucceededSavePage: ($) => $.evolve({ draft: saved($.model.draft) }),
    FailedSavePage: ($, { problem }) => $.evolve({ draft: saveFailed($.model.draft, problem) }),
    ClickedRetrySave: ($) => {
      const step = retriedSave($.model.draft);

      return $.evolve({ draft: step.draft }).run(...saveCommands(step, $.props.pageId));
    },
    RequestedComment: ($, { anchor }) =>
      Option.match(requestedComment($.model.panel, anchor), {
        onNone: () => $.model,
        onSome: (panel) => $.evolve({ panel }).run(...focusNewComment),
      }),
    ClickedHighlight: ($, { threadId }) => {
      const panel = pickedThread($.model.panel, threadId, openThreadIds($.queries.threads));

      return panel === $.model.panel ? $.model : $.evolve({ panel }).run(...focusThread(threadId));
    },
    HoveredHighlight: ($, { threadId }) =>
      $.evolve({
        panel: hoveredHighlight($.model.panel, threadId, openThreadIds($.queries.threads)),
      }),
    LeftHighlight: ($, { threadId }) => $.evolve({ panel: leftHighlight($.model.panel, threadId) }),
    ElapsedHoverDelay: ($) => $.evolve({ panel: elapsedHoverDelay($.model.panel) }),
    ElapsedPeekGrace: ($) => $.evolve({ panel: elapsedPeekGrace($.model.panel) }),
    EnteredPanel: ($) => $.evolve({ panel: enteredPanel($.model.panel) }),
    LeftPanel: ($) => $.evolve({ panel: leftPanel($.model.panel) }),
    EngagedPanel: ($) => $.evolve({ panel: engagedPeek($.model.panel) }),
    ClickedComments: ($) => $.evolve({ panel: toggledAllThreads($.model.panel) }),
    ClickedAllComments: ($) => $.evolve({ panel: wentBackToAllThreads($.model.panel) }),
    ClickedClosePanel: ($) => $.evolve({ panel: closedPanel($.model.panel) }),
    PressedEscape: ($) => $.evolve({ panel: closedPanel($.model.panel) }),
    PlacedHighlights: ($, { detached }) => $.evolve({ detached }),
    ClickedRetryLoadThreads: ($) => $.run(ReloadCommentThreads.make({ pageId: $.props.pageId })),
    UpdatedComment: ($, { value }) =>
      Option.match(editedComment($.model.panel, value), {
        onNone: () => $.model,
        onSome: (panel) => $.evolve({ panel }),
      }),
    SubmittedComment: ($) =>
      Option.match(submittedComment($.model.panel), {
        onNone: () => $.model,
        onSome: ({ next, anchor, text }) =>
          $.evolve({ panel: next }).run(startThread($.props.pageId, anchor, text)),
      }),
    SucceededStartThread: ($, { thread }) =>
      Option.match(startedThread($.model.panel, thread.id), {
        onNone: () => $.model,
        onSome: (panel) => $.evolve({ panel }),
      }),
    FailedStartThread: ($, { problem }) =>
      Option.match(failedThread($.model.panel, problem), {
        onNone: () => $.model,
        onSome: (panel) => $.evolve({ panel }),
      }),
    UpdatedReply: ($, { threadId, value }) =>
      Option.match(editedReply($.model.replies, threadId, value), {
        onNone: () => $.model,
        onSome: (replies) => $.evolve({ replies }),
      }),
    SubmittedReply: ($, { threadId }) =>
      Option.match(submittedReply($.model.replies, threadId), {
        onNone: () => $.model,
        onSome: ({ next, text }) =>
          $.evolve({ replies: next }).run(sendReply($.props.pageId, threadId, text)),
      }),
    SucceededReply: ($, { thread }) =>
      $.evolve({ replies: (replies) => withReply(replies, thread.id, Option.none()) }),
    FailedReply: ($, { threadId, problem }) =>
      Option.match(failedReply($.model.replies, threadId, problem), {
        onNone: () => $.model,
        onSome: (replies) => $.evolve({ replies }),
      }),
    ClickedResolve: ($, { threadId }) =>
      Option.match(
        startedStatusChange($.model.statusChanges, StatusChange.Resolving({ threadId })),
        {
          onNone: () => $.model,
          onSome: (statusChanges) =>
            $.evolve({ statusChanges }).run(resolveThread($.props.pageId, threadId)),
        },
      ),
    ClickedReopen: ($, { threadId }) =>
      Option.match(
        startedStatusChange($.model.statusChanges, StatusChange.Reopening({ threadId })),
        {
          onNone: () => $.model,
          onSome: (statusChanges) =>
            $.evolve({ statusChanges }).run(reopenThread($.props.pageId, threadId)),
        },
      ),
    SucceededChangeStatus: ($, { thread }) =>
      $.evolve({
        statusChanges: (changes) => withStatusChange(changes, thread.id, Option.none()),
        panel: (panel) => (isOpen(thread) ? panel : resolvedThread(panel, thread.id)),
      }),
    FailedChangeStatus: ($, { threadId, problem }) =>
      Option.match(failedStatusChange($.model.statusChanges, threadId, problem), {
        onNone: () => $.model,
        onSome: (statusChanges) => $.evolve({ statusChanges }),
      }),
    ClickedThread: ($, { threadId }) => {
      const panel = pickedThread($.model.panel, threadId, openThreadIds($.queries.threads));

      return panel === $.model.panel ? $.model : $.evolve({ panel }).run(...focusThread(threadId));
    },
    ToggledResolved: ($, { isOpen: isExpanded }) =>
      $.evolve({
        panel: toggledResolved($.model.panel, isExpanded ? "Expanded" : "Collapsed"),
      }),
  },
  subscriptions: ({ model }) => [
    Option.match(waitingText(model.draft), {
      onNone: () => null,
      onSome: (text) =>
        Subscription.make("autosave", text, () =>
          after(saveDelay, PageEditorMessage.ElapsedSaveDelay()),
        ),
    }),
    ...panelSubscriptions(model.panel),
  ],
  view: (h, model) => {
    const i18n = i18nFor(h.props.locale);
    const agents = Option.getOrElse(loadedValue(loadStateOf(h.queries.agents)), () => []);
    const threads = loadStateOf(h.queries.threads);

    const context: PageContext = {
      locale: h.props.locale,
      i18n,
      pageId: h.props.pageId,
      mainAgentName: h.props.mainAgentName,
      maybeMainAgent: loadedValue(loadStateOf(h.queries.mainAgent)),
      entries: Option.getOrElse(loadedValue(loadStateOf(h.queries.pages)), () => []),
    };

    const rail = CommentsPanel(h, {
      i18n,
      threads,
      panel: model.panel,
      replies: model.replies,
      statusChanges: model.statusChanges,
      detached: model.detached,
    });

    const commentsButton = CommentsButton(h, {
      i18n,
      openCount: Option.match(loadedValue(threads), {
        onNone: () => 0,
        onSome: (loaded) => loaded.filter(isOpen).length,
      }),
      isListOpen: isListOpen(model.panel),
    });

    return ScrollingPageWithRail(h, {
      railLabel: i18n._(copy.comments),
      rail,
      railWhenStacked: CommentPanel.guards.Pinned(model.panel) ? "Sheet" : "Hidden",
      content: LoadState.$match(loadStateOf(h.queries.page), {
        Loading: () => [PathBar(h, context), PageSkeleton(h, { label: i18n._(copy.loading) })],
        Failed: ({ problem }) => FailedContent(h, problem, context),
        Loaded: ({ value: page }) => [
          PageBar(h, context, { page, draft: model.draft, commentsButton }),
          WorkView(h, page.work, context),
          SaveProblem(h, model.draft, i18n),
          MarkdownEditor(h, {
            markdown: shownText(model.draft, page.content),
            opening: isUntouched(page.content, i18n._(untitled)) ? "InTitle" : "Unfocused",
            agents: agents.map(mentionAgent),
            label: i18n._(copy.editorLabel),
            placeholder: translateWith(i18n, copy.emptyHint, { name: h.props.mainAgentName }),
            titlePlaceholder: i18n._(untitled),
            highlights: highlightsOf(
              Option.getOrElse(loadedValue(threads), () => []),
              shownThread(model.panel),
            ),
            commentLabel: i18n._(copy.comment),
            onReport: editorMessage,
          }).key("editor"),
          SubpagesView(h, context),
        ],
      }),
    });
  },
});

export const PageEditor = PageEditorNoDeps.pipe(
  Component.provide(
    Layer.mergeAll(
      GetPage.layer,
      ListCommentThreads.layer,
      ListPages.layer,
      ListAgents.layer,
      GetMainAgent.layer,
      pageEditorCommandsLayer,
    ).pipe(Layer.provideMerge(CawApi.layer)),
  ),
);
