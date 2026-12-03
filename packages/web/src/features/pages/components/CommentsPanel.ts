import type { Comment, CommentThread, ThreadId } from "@caw/plugin-web/page-comment";
import { CommentAuthor, ThreadWork } from "@caw/plugin-web/page-comment";
import type { AgentSummary } from "@caw/plugin-web/web-agent";
import type { I18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { DateTime, Option } from "effect";
import type { View } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button, IconButton } from "#components/Button";
import type { ThreadComment } from "#components/CommentThread";
import { CommentThread as CommentThreadCard } from "#components/CommentThread";
import { CompactComposer } from "#components/Composer";
import { DisclosureSection } from "#components/DisclosureSection";
import { HintText } from "#components/HintText";
import { parseMarkdown } from "#components/markdown";
import { ActionNotice } from "#components/Notice";
import { StatusText } from "#components/StatusText";
import { RailPanel, RailPanelHeader } from "#components/RailPanel";
import type { ApiProblem } from "#domain/apiProblem";
import { problemCopy } from "#domain/apiProblem";
import type { LoadState } from "#domain/loadState";
import { LoadState as LoadStates } from "#domain/loadState";
import { translateWith } from "../../../i18n/translate.ts";
import type { ReplyDraft, Send, StatusChange } from "../domain/commentDrafts.ts";
import {
  isSending,
  replyOf,
  Send as Sends,
  sendableText,
  StatusChange as StatusChanges,
  statusChangeOf,
} from "../domain/commentDrafts.ts";
import type { CommentPanel, PinnedView, ResolvedList } from "../domain/commentPanel.ts";
import {
  CommentPanel as CommentPanels,
  PinnedView as PinnedViews,
} from "../domain/commentPanel.ts";
import { isOpen, shortQuote } from "../domain/commentThreads.ts";
import { agentAvatar } from "./agentAvatar.ts";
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
  composerLabel: msg`Comment on the selected text`,
  composerPlaceholder: msg`Add a comment`,
  send: msg`Comment`,
  sending: msg`Sending…`,
  sendFailed: msg({ message: "Your comment was not sent. {reason}" }),
  sendAgain: msg`Send again`,
  threadLabel: msg({ message: "Comment on “{quote}”" }),
  detached: msg`The text this comment was on is gone.`,
  you: msg`You`,
  replying: msg({ message: "{name} is replying…" }),
  replyLabel: msg`Reply`,
  replyPlaceholder: msg`Reply`,
  sendReply: msg`Send reply`,
  replyFailed: msg({ message: "Your reply was not sent. {reason}" }),
  resolve: msg`Resolve`,
  resolving: msg`Resolving…`,
  reopen: msg`Reopen`,
  reopening: msg`Reopening…`,
  statusFailed: msg({ message: "That did not go through. {reason}" }),
  resolved: msg({ message: "Resolved ({count})" }),
};

type H = Html.H<PageEditorMessage>;

export const NewCommentField = Html.ref("NewCommentField", "textarea");

export const ThreadCard = Html.ref("ThreadCard", "article");

export interface CommentsPanelInput {
  readonly i18n: I18n;
  readonly agents: ReadonlyArray<AgentSummary>;
  readonly threads: LoadState<ReadonlyArray<CommentThread>>;
  readonly panel: CommentPanel;
  readonly replies: ReadonlyArray<ReplyDraft>;
  readonly statusChanges: ReadonlyArray<StatusChange>;
  readonly detached: ReadonlyArray<ThreadId>;
}

const reason = (i18n: I18n, problem: ApiProblem) => i18n._(problemCopy[problem]);

const canSend = (send: Send, text: string) => !isSending(send) && Option.isSome(sendableText(text));

const authorName = (comment: Comment, i18n: I18n) =>
  CommentAuthor.match(comment.author, {
    Person: () => i18n._(copy.you),
    Agent: ({ agentName }) => agentName,
  });

const threadComment = (comment: Comment, input: CommentsPanelInput): ThreadComment => {
  const name = authorName(comment, input.i18n);

  return {
    id: comment.id,
    author: name,
    face: CommentAuthor.match(comment.author, {
      Person: () => ({ _tag: "Initial" as const, name }),
      Agent: ({ agentId }) => ({
        _tag: "Picture" as const,
        item: agentAvatar(input.agents, agentId, name),
      }),
    }),
    time: input.i18n.date(DateTime.toDateUtc(comment.at), {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }),
    fullTime: input.i18n.date(DateTime.toDateUtc(comment.at), {
      dateStyle: "full",
      timeStyle: "short",
    }),
    dateTime: DateTime.formatIso(comment.at),
    body: CommentAuthor.match(comment.author, {
      Person: () => ({ _tag: "Plain" as const, text: comment.text }),
      Agent: () => ({ _tag: "Markdown" as const, blocks: parseMarkdown(comment.text) }),
    }),
  };
};

const replyingStatus = (thread: CommentThread, i18n: I18n) =>
  ThreadWork.match(thread.work, {
    Idle: () => Option.none(),
    Replying: ({ agentName }) =>
      Option.some(translateWith(i18n, copy.replying, { name: agentName })),
  });

const sendProblem = (h: H, send: Send, onAction: PageEditorMessage, i18n: I18n) =>
  Sends.match(send, {
    Writing: () => null,
    Sending: () => null,
    Failed: ({ problem }) =>
      ActionNotice(h, {
        text: translateWith(i18n, copy.sendFailed, { reason: reason(i18n, problem) }),
        tone: "Problem",
        actionLabel: i18n._(copy.sendAgain),
        onAction,
      }),
  });

const ReplyView = (h: H, threadId: ThreadId, input: CommentsPanelInput) => {
  const maybeReply = replyOf(input.replies, threadId);
  const text = Option.match(maybeReply, { onNone: () => "", onSome: (reply) => reply.text });
  const send = Option.match(maybeReply, { onNone: () => Sends.Writing(), onSome: (r) => r.send });
  const submit = PageEditorMessage.SubmittedReply({ threadId });

  return [
    CompactComposer(h, {
      key: `${threadId}-reply`,
      maybeRef: Option.none(),
      label: input.i18n._(copy.replyLabel),
      placeholder: input.i18n._(copy.replyPlaceholder),
      value: text,
      onInput: (value) => PageEditorMessage.UpdatedReply({ threadId, value }),
      onSubmit: submit,
      action: "Send",
      actionLabel: input.i18n._(copy.sendReply),
      onAction: submit,
      isActionEnabled: canSend(send, text),
    }),
    Sends.match(send, {
      Writing: () => null,
      Sending: () => null,
      Failed: ({ problem }) =>
        ActionNotice(h, {
          text: translateWith(input.i18n, copy.replyFailed, {
            reason: reason(input.i18n, problem),
          }),
          tone: "Problem",
          actionLabel: input.i18n._(copy.sendAgain),
          onAction: submit,
        }),
    }),
  ];
};

/** Resolve or Reopen, which sits at the top of a thread, and says so while Caw works on it. */
const StatusAction = (h: H, thread: CommentThread, input: CommentsPanelInput) => {
  const maybeChange = statusChangeOf(input.statusChanges, thread.id);

  const pendingLabel = Option.flatMap(maybeChange, (change) =>
    StatusChanges.match(change, {
      Resolving: () => Option.some(input.i18n._(copy.resolving)),
      Reopening: () => Option.some(input.i18n._(copy.reopening)),
      Failed: () => Option.none(),
    }),
  );

  const action = isOpen(thread)
    ? {
        label: copy.resolve,
        icon: "check" as const,
        onPress: PageEditorMessage.ClickedResolve({ threadId: thread.id }),
      }
    : {
        label: copy.reopen,
        icon: "retry" as const,
        onPress: PageEditorMessage.ClickedReopen({ threadId: thread.id }),
      };

  return IconButton(h, {
    label: Option.getOrElse(pendingLabel, () => input.i18n._(action.label)),
    icon: action.icon,
    onPress: action.onPress,
    isDisabled: Option.isSome(pendingLabel),
    variant: "Ghost",
  });
};

const statusFailure = (h: H, thread: CommentThread, input: CommentsPanelInput) =>
  Option.flatMap(statusChangeOf(input.statusChanges, thread.id), (change) =>
    StatusChanges.match(change, {
      Resolving: () => Option.none(),
      Reopening: () => Option.none(),
      Failed: ({ problem }) =>
        Option.some(
          StatusText(h, {
            text: translateWith(input.i18n, copy.statusFailed, {
              reason: reason(input.i18n, problem),
            }),
            tone: "Problem",
          }),
        ),
    }),
  ).pipe(Option.getOrNull);

const ThreadView = (
  h: H,
  thread: CommentThread,
  input: CommentsPanelInput,
  maybeOnSelect: Option.Option<PageEditorMessage>,
) =>
  CommentThreadCard(h, {
    maybeRef: Option.some(ThreadCard.at(thread.id)),
    label: translateWith(input.i18n, copy.threadLabel, { quote: shortQuote(thread.anchor.quote) }),
    quote: thread.anchor.quote,
    actions: StatusAction(h, thread, input),
    maybeNote: input.detached.includes(thread.id)
      ? Option.some(input.i18n._(copy.detached))
      : Option.none(),
    comments: thread.comments.map((comment) => threadComment(comment, input)),
    maybeStatus: replyingStatus(thread, input.i18n),
    footer: [
      statusFailure(h, thread, input),
      ...(isOpen(thread) ? ReplyView(h, thread.id, input) : []),
    ],
    maybeOnSelect,
  }).key(thread.id);

const NewCommentView = (
  h: H,
  view: Extract<PinnedView, { readonly _tag: "NewComment" }>,
  input: CommentsPanelInput,
) =>
  CommentThreadCard(h, {
    maybeRef: Option.none(),
    label: input.i18n._(copy.newComment),
    quote: view.anchor.quote,
    actions: null,
    maybeNote: Option.none(),
    comments: [],
    maybeStatus: isSending(view.send) ? Option.some(input.i18n._(copy.sending)) : Option.none(),
    footer: [
      CompactComposer(h, {
        key: "new-comment",
        maybeRef: Option.some(NewCommentField),
        label: input.i18n._(copy.composerLabel),
        placeholder: input.i18n._(copy.composerPlaceholder),
        value: view.text,
        onInput: (value) => PageEditorMessage.UpdatedComment({ value }),
        onSubmit: PageEditorMessage.SubmittedComment(),
        action: "Send",
        actionLabel: input.i18n._(copy.send),
        onAction: PageEditorMessage.SubmittedComment(),
        isActionEnabled: canSend(view.send, view.text),
      }),
      sendProblem(h, view.send, PageEditorMessage.SubmittedComment(), input.i18n),
    ],
    maybeOnSelect: Option.none(),
  }).key("new-comment");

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
    NewComment: (newComment) => [NewCommentView(h, newComment, input)],
  });

const PinnedContent = (h: H, view: PinnedView, input: CommentsPanelInput) =>
  LoadStates.$match(input.threads, {
    Loading: (): View.Children<PageEditorMessage, never> =>
      PinnedViews.guards.NewComment(view) ? [NewCommentView(h, view, input)] : [],
    Failed: ({ problem }): View.Children<PageEditorMessage, never> => [
      ActionNotice(h, {
        text: translateWith(input.i18n, copy.loadFailed, {
          reason: reason(input.i18n, problem),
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
