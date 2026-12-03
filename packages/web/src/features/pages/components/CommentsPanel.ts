import type { CommentThread, ThreadId } from "@caw/plugin-web/page-comment";
import type { I18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { Option } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { Button } from "#components/Button";
import { DisclosureSection } from "#components/DisclosureSection";
import { HintText } from "#components/HintText";
import { ActionNotice } from "#components/Notice";
import { RailPanel, RailPanelHeader } from "#components/RailPanel";
import { problemCopy } from "#domain/apiProblem";
import type { LoadState } from "#domain/loadState";
import { LoadState as LoadStates } from "#domain/loadState";
import { translateWith } from "../../../i18n/translate.ts";
import type { CommentPanel, PinnedView, ResolvedList } from "../domain/commentPanel.ts";
import {
  CommentPanel as CommentPanels,
  PinnedView as PinnedViews,
} from "../domain/commentPanel.ts";
import { isOpen } from "../domain/commentThreads.ts";
import type { ThreadViewInput } from "./CommentThreadView.ts";
import { ThreadView } from "./CommentThreadView.ts";
import { NewCommentView } from "./NewCommentView.ts";
import { PageEditorMessage } from "./pageEditorMessage.ts";

const copy = {
  title: msg`Comments`,
  allComments: msg`All comments`,
  close: msg`Close comments`,
  open: msg({
    message: "{count, plural, =0 {Comments} one {# comment} other {# comments}}",
  }),
  emptyHint: msg`Select text in the page and choose Comment to ask an agent about it.`,
  loadFailed: msg({ message: "The comments did not load. {reason}" }),
  retry: msg`Try again`,
  newComment: msg`New comment`,
  resolved: msg({ message: "Resolved ({count})" }),
};

type H = Html.H<PageEditorMessage>;

export interface CommentsPanelInput extends ThreadViewInput {
  readonly threads: LoadState<ReadonlyArray<CommentThread>>;
  readonly panel: CommentPanel;
}

const pickThread = (thread: CommentThread) =>
  Option.some(PageEditorMessage.ClickedThread({ threadId: thread.id }));

const AllThreadsView = (
  h: H,
  threads: ReadonlyArray<CommentThread>,
  resolvedList: ResolvedList,
  input: CommentsPanelInput,
): View.Children<PageEditorMessage, never> => {
  const open = threads.filter(isOpen);
  const resolved = threads.filter((thread) => !isOpen(thread));

  return [
    open.length === 0 ? HintText(h, { text: input.i18n._(copy.emptyHint) }) : null,
    ...open.map((thread) => ThreadView(h, thread, input, pickThread(thread))),
    resolved.length === 0
      ? null
      : DisclosureSection(h, {
          key: "resolved-comments",
          title: translateWith(input.i18n, copy.resolved, {
            count: input.i18n.number(resolved.length),
          }),
          isOpen: resolvedList === "Expanded",
          onToggle: (isExpanded) => PageEditorMessage.ToggledResolved({ isOpen: isExpanded }),
          children: resolved.map((thread) => ThreadView(h, thread, input, Option.none())),
        }),
  ];
};

const threadOf = (threads: ReadonlyArray<CommentThread>, threadId: ThreadId) =>
  Option.fromNullishOr(threads.find((thread) => thread.id === threadId));

const LoadedView = (
  h: H,
  threads: ReadonlyArray<CommentThread>,
  view: PinnedView,
  input: CommentsPanelInput,
): View.Children<PageEditorMessage, never> =>
  PinnedViews.match(view, {
    AllThreads: ({ resolved }) => AllThreadsView(h, threads, resolved, input),
    Thread: ({ threadId }) =>
      Option.match(threadOf(threads, threadId), {
        onNone: () => AllThreadsView(h, threads, "Collapsed", input),
        onSome: (thread) => [ThreadView(h, thread, input, Option.none())],
      }),
    NewComment: (newComment) => [NewCommentView(h, newComment, input.i18n)],
  });

const PinnedContent = (h: H, view: PinnedView, input: CommentsPanelInput) =>
  LoadStates.$match(input.threads, {
    Loading: (): View.Children<PageEditorMessage, never> =>
      PinnedViews.guards.NewComment(view) ? [NewCommentView(h, view, input.i18n)] : [],
    Failed: ({ problem }): View.Children<PageEditorMessage, never> => [
      ActionNotice(h, {
        text: translateWith(input.i18n, copy.loadFailed, {
          reason: input.i18n._(problemCopy[problem]),
        }),
        tone: "Problem",
        actionLabel: input.i18n._(copy.retry),
        onAction: PageEditorMessage.ClickedRetryLoadThreads(),
      }),
    ],
    Loaded: ({ value }) => LoadedView(h, value, view, input),
  });

const PinnedTitle = (h: H, view: PinnedView, i18n: I18n) =>
  PinnedViews.match(view, {
    AllThreads: () => i18n._(copy.title),
    Thread: () =>
      Button(h, {
        label: i18n._(copy.allComments),
        variant: "Ghost",
        onPress: PageEditorMessage.ClickedAllComments(),
        isDisabled: false,
        maybeIcon: Option.some("arrowLeft"),
        isWide: false,
      }),
    NewComment: () => i18n._(copy.newComment),
  });

const panelEvents = {
  onPointerEnter: PageEditorMessage.EnteredPanel(),
  onPointerLeave: PageEditorMessage.LeftPanel(),
  onEngage: PageEditorMessage.EngagedPanel(),
};

const loadedThreads = (input: CommentsPanelInput) =>
  LoadStates.$match(input.threads, {
    Loading: () => [],
    Failed: () => [],
    Loaded: ({ value }) => value,
  });

/**
 * The comments panel, as its state says: nothing while closed, a hovered thread while it peeks,
 * or what the person pinned open, with a close button.
 */
export const CommentsPanel = (h: H, input: CommentsPanelInput) =>
  CommentPanels.match(input.panel, {
    Closed: () => null,
    Hovering: () => null,
    Peeking: ({ threadId }) =>
      Option.match(Option.filter(threadOf(loadedThreads(input), threadId), isOpen), {
        onNone: () => null,
        onSome: (thread) =>
          RailPanel(h, {
            label: input.i18n._(copy.title),
            header: null,
            content: [ThreadView(h, thread, input, Option.none())],
            ...panelEvents,
          }).key("comments-panel"),
      }),
    Pinned: ({ view }) =>
      RailPanel(h, {
        label: input.i18n._(copy.title),
        header: RailPanelHeader(h, {
          start: PinnedTitle(h, view, input.i18n),
          closeLabel: input.i18n._(copy.close),
          onClose: PageEditorMessage.ClickedClosePanel(),
        }),
        content: PinnedContent(h, view, input),
        ...panelEvents,
      }).key("comments-panel"),
  });

/** Opens the whole list of threads, and says how many are open. */
export const CommentsButton = (
  h: H,
  options: { readonly i18n: I18n; readonly openCount: number; readonly isListOpen: boolean },
) =>
  Button(h, {
    label: options.i18n._({ ...copy.open, values: { count: options.openCount } }),
    variant: "Ghost",
    onPress: PageEditorMessage.ClickedComments(),
    isDisabled: false,
    maybeIcon: Option.some("comment"),
    isWide: false,
  }).attr("aria-expanded", options.isListOpen ? "true" : "false");
