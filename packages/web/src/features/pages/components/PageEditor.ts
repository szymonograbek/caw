import type { CommentThread } from "@caw/plugin-web/page-comment";
import { ThreadId } from "@caw/plugin-web/page-comment";
import { PageId } from "@caw/plugin-web/page";
import type { AgentSummary } from "@caw/plugin-web/web-agent";
import { msg } from "@lingui/core/macro";
import { Duration, Effect, Layer, Option, Schema, Stream } from "effect";
import { Component, Subscription } from "effect/ui";
import { Html } from "effect/ui/html";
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
import {
  NewComment,
  ReplyDraft,
  ResolvedList,
  StatusChange,
  withReply,
  withStatusChange,
} from "../domain/commentDrafts.ts";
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
} from "../domain/commentFlow.ts";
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
import { CommentsRail } from "./CommentsRail.ts";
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
  FailedView,
  Header,
  listedTitle,
  PathView,
  SaveProblem,
  SaveStatus,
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

const mentionAgent = (agent: AgentSummary) => ({
  handle: agent.handle,
  name: agent.name,
  description: agent.description,
});

const highlightsOf = (
  threads: ReadonlyArray<CommentThread>,
  maybeSelected: Option.Option<ThreadId>,
): ReadonlyArray<Highlight> =>
  threads.flatMap((thread) =>
    isOpen(thread)
      ? [
          {
            id: thread.id,
            anchor: thread.anchor,
            emphasis: Option.contains(maybeSelected, thread.id) ? "Selected" : "Normal",
          },
        ]
      : [],
  );

const PageEditorDef = Html.component({
  name: "PageEditor",
  props: Schema.Struct({ locale: LocaleSchema, pageId: PageId, mainAgentName: Schema.String }),
  model: Schema.Struct({
    draft: PageDraft,
    newComment: NewComment,
    replies: Schema.Array(ReplyDraft),
    statusChanges: Schema.Array(StatusChange),
    maybeSelected: Schema.Option(ThreadId),
    resolvedList: ResolvedList,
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
    RequestedComment: ({ anchor }) => PageEditorMessage.RequestedComment({ anchor }),
    SelectedHighlight: ({ id }) =>
      PageEditorMessage.ClickedHighlight({ threadId: ThreadId.make(id) }),
    PlacedHighlights: ({ missing }) =>
      PageEditorMessage.PlacedHighlights({ detached: missing.map((id) => ThreadId.make(id)) }),
  });

const saveCommands = (step: DraftStep, pageId: PageId) =>
  Option.toArray(Option.map(step.maybeSave, (edit) => savePage(pageId, edit)));

export const PageEditorNoDeps = PageEditorDef.make({
  init: () => ({
    draft: PageDraft.Synced(),
    newComment: NewComment.Closed(),
    replies: [],
    statusChanges: [],
    maybeSelected: Option.none(),
    resolvedList: "Collapsed",
    detached: [],
  }),
  update: {
    ClickedRetryLoad: ($) => $.run(ReloadPage.make({ pageId: $.props.pageId })),
    ChangedMarkdown: ($, { markdown }) =>
      Option.match(loadedValue(loadStateOf($.queries.page)), {
        onNone: () => $.model,
        onSome: (page) => $.evolve({ draft: typed($.model.draft, page.content, markdown) }),
      }),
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
      Option.match(requestedComment($.model.newComment, anchor), {
        onNone: () => $.model,
        onSome: (newComment) => $.evolve({ newComment }).run(...focusNewComment),
      }),
    ClickedHighlight: ($, { threadId }) =>
      $.evolve({ maybeSelected: Option.some(threadId) }).run(...focusThread(threadId)),
    PlacedHighlights: ($, { detached }) => $.evolve({ detached }),
    ClickedRetryLoadThreads: ($) => $.run(ReloadCommentThreads.make({ pageId: $.props.pageId })),
    UpdatedComment: ($, { value }) =>
      Option.match(editedComment($.model.newComment, value), {
        onNone: () => $.model,
        onSome: (newComment) => $.evolve({ newComment }),
      }),
    SubmittedComment: ($) =>
      Option.match(submittedComment($.model.newComment), {
        onNone: () => $.model,
        onSome: ({ next, anchor, text }) =>
          $.evolve({ newComment: next }).run(startThread($.props.pageId, anchor, text)),
      }),
    ClickedCancelComment: ($) =>
      Option.match(cancelledComment($.model.newComment), {
        onNone: () => $.model,
        onSome: (newComment) => $.evolve({ newComment }),
      }),
    SucceededStartThread: ($, { thread }) =>
      Option.match(startedThread($.model.newComment), {
        onNone: () => $.model,
        onSome: (newComment) => $.evolve({ newComment, maybeSelected: Option.some(thread.id) }),
      }),
    FailedStartThread: ($, { problem }) =>
      Option.match(failedThread($.model.newComment, problem), {
        onNone: () => $.model,
        onSome: (newComment) => $.evolve({ newComment }),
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
        maybeSelected: (selected) =>
          isOpen(thread) ? selected : Option.filter(selected, (id) => id !== thread.id),
      }),
    FailedChangeStatus: ($, { threadId, problem }) =>
      Option.match(failedStatusChange($.model.statusChanges, threadId, problem), {
        onNone: () => $.model,
        onSome: (statusChanges) => $.evolve({ statusChanges }),
      }),
    ClickedThread: ($, { threadId }) => $.evolve({ maybeSelected: Option.some(threadId) }),
    ToggledResolved: ($, { isOpen: isExpanded }) =>
      $.evolve({ resolvedList: isExpanded ? "Expanded" : "Collapsed" }),
  },
  subscriptions: ({ model }) => [
    Option.match(waitingText(model.draft), {
      onNone: () => null,
      onSome: (text) =>
        Subscription.make("autosave", text, () =>
          Stream.fromEffect(
            Effect.sleep(saveDelay).pipe(Effect.as(PageEditorMessage.ElapsedSaveDelay())),
          ),
        ),
    }),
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
      agents,
      maybeMainAgent: loadedValue(loadStateOf(h.queries.mainAgent)),
      entries: Option.getOrElse(loadedValue(loadStateOf(h.queries.pages)), () => []),
    };

    const rail = CommentsRail(h, {
      i18n,
      agents,
      threads,
      newComment: model.newComment,
      replies: model.replies,
      statusChanges: model.statusChanges,
      maybeSelected: model.maybeSelected,
      resolvedList: model.resolvedList,
      detached: model.detached,
    });

    return LoadState.$match(loadStateOf(h.queries.page), {
      Loading: () =>
        ScrollingPageWithRail(h, {
          railLabel: i18n._(copy.comments),
          rail,
          header: Header(h, listedTitle(context), [], context, []),
          content: [PathView(h, context), PageSkeleton(h, { label: i18n._(copy.loading) })],
        }),
      Failed: ({ problem }) => FailedView(h, problem, context),
      Loaded: ({ value: page }) =>
        ScrollingPageWithRail(h, {
          railLabel: i18n._(copy.comments),
          rail,
          header: Header(h, page.title, page.present, context, [
            SaveStatus(h, model.draft, page.id, i18n),
          ]),
          content: [
            PathView(h, context),
            WorkView(h, page.work, context),
            SaveProblem(h, model.draft, i18n),
            MarkdownEditor(h, {
              markdown: shownText(model.draft, page.content),
              opening: isUntouched(page, i18n._(untitled)) ? "TitleSelected" : "Unfocused",
              agents: agents.map(mentionAgent),
              label: i18n._(copy.editorLabel),
              placeholder: translateWith(i18n, copy.emptyHint, { name: h.props.mainAgentName }),
              highlights: highlightsOf(
                Option.getOrElse(loadedValue(threads), () => []),
                model.maybeSelected,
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
