import type { CommentThread } from "@caw/plugin-web/page-comment";
import { ThreadId } from "@caw/plugin-web/page-comment";
import type { AgentSummary } from "@caw/plugin-web/web-agent";
import { msg } from "@lingui/core/macro";
import { Layer, Option, Schema } from "effect";
import { Command, Component, Router } from "effect/ui";
import { Html } from "effect/ui/html";
import { GetMainAgent } from "#queries/GetMainAgent";
import { GetPage } from "#queries/GetPage";
import { ListAgents } from "#queries/ListAgents";
import { ListCommentThreads } from "#queries/ListCommentThreads";
import { ListPages } from "#queries/ListPages";
import { ScrollingPageWithRail } from "#components/PageLayout";
import type { Highlight } from "#components/pageEditor/highlights";
import type { EditorOpening } from "#components/pageEditor/MarkdownEditor";
import { EditorReport, MarkdownEditor } from "#components/pageEditor/MarkdownEditor";
import { PageSkeleton } from "#components/Skeleton";
import { LoadState, loadedValue, loadStateOf } from "#domain/loadState";
import { i18nFor } from "../../../i18n/i18n.ts";
import type { Locale } from "../../../i18n/locales.ts";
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
import type { CreationStep, SavedStep } from "../domain/editorPage.ts";
import {
  createdPage,
  createFailed,
  EditorPage,
  leftTitle,
  Leaving,
  OpenedPage,
  openedPage,
  requestedLeave,
  retriedCreate,
  savedPageId,
  stepSaved,
  typedDraft,
} from "../domain/editorPage.ts";
import { untitled } from "../domain/newPage.ts";
import {
  pausedTyping,
  retriedSave,
  saved,
  saveFailed,
  shownText,
  typed,
} from "../domain/pageDraft.ts";
import { CommentsButton, CommentsPanel } from "./CommentsPanel.ts";
import {
  createPage,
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
  CreateProblem,
  DraftBar,
  FailedContent,
  PageBar,
  PathBar,
  SaveProblem,
  SubpagesView,
  WorkView,
} from "./PageEditorSections.ts";
import { PageEditorEvents, PageEditorMessage } from "./pageEditorMessage.ts";
import { pageSubscriptions, panelSubscriptions } from "./pageEditorSubscriptions.ts";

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

/** What a saved Page's queries load; a draft loads nothing. */
const pageArgs = (page: EditorPage) =>
  Option.match(savedPageId(page), {
    onNone: () => undefined,
    onSome: (pageId) => ({ pageId }),
  });

const PageEditorDef = Html.component({
  name: "PageEditor",
  props: Schema.Struct({
    locale: LocaleSchema,
    /** Read once, when the editor opens: from then on the Model owns which Page it is. */
    initialPage: OpenedPage,
    mainAgentName: Schema.String,
  }),
  model: Schema.Struct({
    page: EditorPage,
    panel: CommentPanel,
    replies: Schema.Array(ReplyDraft),
    statusChanges: Schema.Array(StatusChange),
    detached: Schema.Array(ThreadId),
  }),
  message: PageEditorMessage,
  events: PageEditorEvents,
  queries: {
    page: { query: GetPage, args: ({ model }) => pageArgs(model.page) },
    threads: { query: ListCommentThreads, args: ({ model }) => pageArgs(model.page) },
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

const saveCommands = (step: SavedStep) =>
  Option.toArray(Option.map(step.maybeSave, ({ pageId, edit }) => savePage(pageId, edit)));

const createCommands = (step: CreationStep) =>
  Option.toArray(Option.map(step.maybeCreate, createPage));

/**
 * The title a draft left without one gets. It is written into the Page, so it is in the
 * person's language, like the text they type.
 */
const untitledIn = (locale: Locale) => i18nFor(locale)._(untitled);

const goOn = (attempt: Router.Attempt) => Router.Retry.make({ attempt }).pipe(Command.asNoop);

export const PageEditorNoDeps = PageEditorDef.make({
  init: ($) => ({
    page: openedPage($.props.initialPage),
    panel: CommentPanel.Closed(),
    replies: [],
    statusChanges: [],
    detached: [],
  }),
  update: {
    ClickedRetryLoad: ($) =>
      Option.match(savedPageId($.model.page), {
        onNone: () => $.model,
        onSome: (pageId) => $.run(ReloadPage.make({ pageId })),
      }),
    ChangedMarkdown: ($, { markdown }) =>
      EditorPage.match($.model.page, {
        New: (draft) => $.evolve({ page: typedDraft(draft, markdown) }),
        Saved: ({ pageId, draft }) =>
          Option.match(loadedValue(loadStateOf($.queries.page)), {
            onNone: () => $.model,
            onSome: (page) =>
              $.evolve({
                page: EditorPage.Saved({ pageId, draft: typed(draft, page.content, markdown) }),
              }),
          }),
      }),
    LeftTitle: ($) => {
      const step = leftTitle($.model.page, untitledIn($.props.locale));

      return $.evolve({ page: step.page }).run(...createCommands(step));
    },
    RequestedLeave: ($, { attempt }) => {
      const leaving = requestedLeave($.model.page, attempt, untitledIn($.props.locale));

      return Leaving.$match(leaving, {
        Go: () => $.run(goOn(attempt)),
        Wait: ({ page }) => $.evolve({ page }),
        Create: ({ page, creation }) => $.evolve({ page }).run(createPage(creation)),
      });
    },
    SucceededCreatePage: ($, { page }) =>
      Option.match(createdPage($.model.page, page), {
        onNone: () => $.model,
        onSome: (created) =>
          $.evolve({ page: created.page }).emit(
            PageEditorEvents.CreatedPage({ pageId: page.id, maybeLeaving: created.maybeLeaving }),
          ),
      }),
    FailedCreatePage: ($, { problem }) => $.evolve({ page: createFailed($.model.page, problem) }),
    ClickedRetryCreate: ($) => {
      const step = retriedCreate($.model.page, untitledIn($.props.locale));

      return $.evolve({ page: step.page }).run(...createCommands(step));
    },
    ElapsedSaveDelay: ($) => {
      const step = stepSaved($.model.page, pausedTyping);

      return $.evolve({ page: step.page }).run(...saveCommands(step));
    },
    SucceededSavePage: ($) =>
      $.evolve({
        page: stepSaved($.model.page, (draft) => ({
          draft: saved(draft),
          maybeSave: Option.none(),
        })).page,
      }),
    FailedSavePage: ($, { problem }) =>
      $.evolve({
        page: stepSaved($.model.page, (draft) => ({
          draft: saveFailed(draft, problem),
          maybeSave: Option.none(),
        })).page,
      }),
    ClickedRetrySave: ($) => {
      const step = stepSaved($.model.page, retriedSave);

      return $.evolve({ page: step.page }).run(...saveCommands(step));
    },
    // A draft has no comments yet: they need a saved Page.
    RequestedComment: ($, { anchor }) =>
      Option.match(
        Option.flatMap(savedPageId($.model.page), () => requestedComment($.model.panel, anchor)),
        {
          onNone: () => $.model,
          onSome: (panel) => $.evolve({ panel }).run(...focusNewComment),
        },
      ),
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
    ClickedRetryLoadThreads: ($) =>
      Option.match(savedPageId($.model.page), {
        onNone: () => $.model,
        onSome: (pageId) => $.run(ReloadCommentThreads.make({ pageId })),
      }),
    UpdatedComment: ($, { value }) =>
      Option.match(editedComment($.model.panel, value), {
        onNone: () => $.model,
        onSome: (panel) => $.evolve({ panel }),
      }),
    SubmittedComment: ($) =>
      Option.match(
        Option.all({ pageId: savedPageId($.model.page), sent: submittedComment($.model.panel) }),
        {
          onNone: () => $.model,
          onSome: ({ pageId, sent: { next, anchor, text } }) =>
            $.evolve({ panel: next }).run(startThread(pageId, anchor, text)),
        },
      ),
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
    SucceededReply: ($, { thread }) =>
      $.evolve({ replies: (replies) => withReply(replies, thread.id, Option.none()) }),
    FailedReply: ($, { threadId, problem }) =>
      Option.match(failedReply($.model.replies, threadId, problem), {
        onNone: () => $.model,
        onSome: (replies) => $.evolve({ replies }),
      }),
    ClickedResolve: ($, { threadId }) =>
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
    ClickedReopen: ($, { threadId }) =>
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
    ...pageSubscriptions(model.page),
    ...panelSubscriptions(model.panel),
  ],
  view: (h, model) => {
    const i18n = i18nFor(h.props.locale);
    const agents = Option.getOrElse(loadedValue(loadStateOf(h.queries.agents)), () => []);
    const threads = loadStateOf(h.queries.threads);
    const railLabel = i18n._(copy.comments);

    const context: PageContext = {
      locale: h.props.locale,
      i18n,
      mainAgentName: h.props.mainAgentName,
      maybeMainAgent: loadedValue(loadStateOf(h.queries.mainAgent)),
      entries: Option.getOrElse(loadedValue(loadStateOf(h.queries.pages)), () => []),
    };

    // One editor for a draft and the Page it becomes: same key, same place among its
    // siblings, so creating the Page keeps the editor, its focus and its caret.
    const editor = (
      markdown: string,
      opening: EditorOpening,
      highlights: ReadonlyArray<Highlight>,
    ) =>
      MarkdownEditor(h, {
        markdown,
        opening,
        agents: agents.map(mentionAgent),
        label: i18n._(copy.editorLabel),
        placeholder: translateWith(i18n, copy.emptyHint, { name: h.props.mainAgentName }),
        titlePlaceholder: i18n._(untitled),
        highlights,
        commentLabel: i18n._(copy.comment),
        onReport: editorMessage,
      }).key("editor");

    return EditorPage.match(model.page, {
      New: (draft) =>
        ScrollingPageWithRail(h, {
          railLabel,
          rail: null,
          railWhenStacked: "Hidden",
          content: [
            DraftBar(h, context, draft),
            // The places a Page's work and subpages take, kept so the editor stays put.
            null,
            CreateProblem(h, draft.creation, i18n),
            editor(draft.text, "InTitle", []),
            null,
          ],
        }),
      Saved: ({ pageId, draft }) =>
        ScrollingPageWithRail(h, {
          railLabel,
          rail: CommentsPanel(h, {
            i18n,
            threads,
            panel: model.panel,
            replies: model.replies,
            statusChanges: model.statusChanges,
            detached: model.detached,
          }),
          railWhenStacked: CommentPanel.guards.Pinned(model.panel) ? "Sheet" : "Hidden",
          content: LoadState.$match(loadStateOf(h.queries.page), {
            Loading: () => [
              PathBar(h, context, pageId),
              PageSkeleton(h, { label: i18n._(copy.loading) }),
            ],
            Failed: ({ problem }) => FailedContent(h, problem, context, pageId),
            Loaded: ({ value: page }) => [
              PageBar(h, context, {
                page,
                draft,
                commentsButton: CommentsButton(h, {
                  i18n,
                  openCount: Option.match(loadedValue(threads), {
                    onNone: () => 0,
                    onSome: (loaded) => loaded.filter(isOpen).length,
                  }),
                  isListOpen: isListOpen(model.panel),
                }),
              }),
              WorkView(h, page.work, context),
              SaveProblem(h, draft, i18n),
              editor(
                shownText(draft, page.content),
                "Unfocused",
                highlightsOf(
                  Option.getOrElse(loadedValue(threads), () => []),
                  shownThread(model.panel),
                ),
              ),
              SubpagesView(h, context, pageId),
            ],
          }),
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
