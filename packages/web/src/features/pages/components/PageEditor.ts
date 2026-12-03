import type { CommentThread } from "@caw/plugin-web/page-comment";
import { ThreadId } from "@caw/plugin-web/page-comment";
import type { AgentSummary } from "@caw/plugin-web/web-agent";
import { msg } from "@lingui/core/macro";
import { Layer, Option } from "effect";
import { Component } from "effect/ui";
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
import { translateWith } from "../../../i18n/translate.ts";
import { CawApi } from "../../../services/CawApi.ts";
import { CommentPanel, PinnedView, shownThread } from "../domain/commentPanel.ts";
import { isOpen } from "../domain/commentThreads.ts";
import { createOnUnload } from "../domain/createOnUnload.ts";
import { Creation, EditorPage, openedPage } from "../domain/editorPage.ts";
import { untitled } from "../domain/newPage.ts";
import { shownText } from "../domain/pageDraft.ts";
import { CommentsButton, CommentsPanel } from "./CommentsPanel.ts";
import { findDraftPage, pageEditorCommandsLayer } from "./pageEditorCommands.ts";
import { commentUpdates } from "./pageEditorCommentUpdates.ts";
import { PageEditorDef } from "./pageEditorDef.ts";
import { pageUpdates } from "./pageEditorPageUpdates.ts";
import type { PageContext } from "./PageEditorSections.ts";
import {
  CreateProblem,
  DraftBar,
  FailedContent,
  PageBar,
  PathBar,
  SaveProblem,
  SubpagesView,
} from "./PageEditorSections.ts";
import { PageEditorMessage } from "./pageEditorMessage.ts";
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

const isListOpen = (panel: CommentPanel): boolean =>
  CommentPanel.guards.Pinned(panel) && PinnedView.guards.AllThreads(panel.view);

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

export const PageEditorNoDeps = PageEditorDef.make({
  init: ($) => {
    const page = openedPage($.props.initialPage);

    const step = $.set({
      page,
      panel: CommentPanel.Closed(),
      replies: [],
      statusChanges: [],
      detached: [],
    });

    return EditorPage.guards.Finding(page) ? step.run(findDraftPage(page.draftKey)) : step;
  },
  update: { ...pageUpdates, ...commentUpdates },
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
      Finding: (draft) =>
        ScrollingPageWithRail(h, {
          railLabel,
          rail: null,
          railWhenStacked: "Hidden",
          content: [
            DraftBar(h, context, { ...draft, creation: Creation.Writing() }, Option.none()),
            PageSkeleton(h, { label: i18n._(copy.loading) }),
          ],
        }),
      New: (draft) =>
        ScrollingPageWithRail(h, {
          railLabel,
          rail: null,
          railWhenStacked: "Hidden",
          content: [
            DraftBar(h, context, draft, createOnUnload(draft, i18n._(untitled))),
            CreateProblem(h, draft.creation, i18n),
            editor(draft.text, "InTitle", []),
            // The place a Page's subpages take, kept so the editor stays put when the draft becomes a Page.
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
      pageEditorCommandsLayer,
    ).pipe(Layer.provideMerge(CawApi.layer)),
  ),
);
