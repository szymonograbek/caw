import type { Comment, CommentThread, ThreadId } from "@caw/plugin-web/page-comment";
import { CommentAuthor, ThreadWork } from "@caw/plugin-web/page-comment";
import type { I18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { DateTime, Option } from "effect";
import { Html } from "effect/ui/html";
import { IconButton } from "#components/Button";
import type { ThreadComment } from "#components/CommentThread";
import { CommentThread as CommentThreadCard } from "#components/CommentThread";
import { CompactComposer } from "#components/Composer";
import { parseMarkdown } from "#components/markdown";
import { ActionNotice } from "#components/Notice";
import { StatusText } from "#components/StatusText";
import { problemCopy } from "#domain/apiProblem";
import { translateWith } from "../../../i18n/translate.ts";
import type { ReplyDraft, StatusChange } from "../domain/commentDrafts.ts";
import {
  canSend,
  replyOf,
  Send as Sends,
  StatusChange as StatusChanges,
  statusChangeOf,
} from "../domain/commentDrafts.ts";
import { isOpen, shortQuote } from "../domain/commentThreads.ts";
import { agentAvatar } from "./agentAvatar.ts";
import { PageEditorMessage } from "./pageEditorMessage.ts";

const copy = {
  threadLabel: msg({ message: "Comment on “{quote}”" }),
  detached: msg`The text this comment was on is gone.`,
  you: msg`You`,
  replying: msg({ message: "{name} is replying…" }),
  replyLabel: msg`Reply`,
  replyPlaceholder: msg`Reply`,
  sendReply: msg`Send reply`,
  replyFailed: msg({ message: "Your reply was not sent. {reason}" }),
  sendAgain: msg`Send again`,
  resolve: msg`Resolve`,
  resolving: msg`Resolving…`,
  reopen: msg`Reopen`,
  reopening: msg`Reopening…`,
  statusFailed: msg({ message: "That did not go through. {reason}" }),
};

type H = Html.H<PageEditorMessage>;

export const ThreadCard = Html.ref("ThreadCard", "article");

/** What a thread's card shows beside the thread itself: its reply draft, status change and anchor. */
export interface ThreadViewInput {
  readonly i18n: I18n;
  readonly replies: ReadonlyArray<ReplyDraft>;
  readonly statusChanges: ReadonlyArray<StatusChange>;
  readonly detached: ReadonlyArray<ThreadId>;
}

const authorName = (comment: Comment, i18n: I18n) =>
  CommentAuthor.match(comment.author, {
    Person: () => i18n._(copy.you),
    Agent: ({ agentName }) => agentName,
  });

const threadComment = (comment: Comment, i18n: I18n): ThreadComment => {
  const name = authorName(comment, i18n);

  return {
    id: comment.id,
    author: name,
    face: CommentAuthor.match(comment.author, {
      Person: () => ({ _tag: "Initial" as const, name }),
      Agent: ({ agentId }) => ({
        _tag: "Picture" as const,
        item: agentAvatar(agentId, name),
      }),
    }),
    time: i18n.date(DateTime.toDateUtc(comment.at), {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }),
    fullTime: i18n.date(DateTime.toDateUtc(comment.at), {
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

const ReplyView = (h: H, threadId: ThreadId, input: ThreadViewInput) => {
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
            reason: input.i18n._(problemCopy[problem]),
          }),
          tone: "Problem",
          actionLabel: input.i18n._(copy.sendAgain),
          onAction: submit,
        }),
    }),
  ];
};

/** Resolve or Reopen, which sits at the top of a thread, and says so while Caw works on it. */
const StatusAction = (h: H, thread: CommentThread, input: ThreadViewInput) => {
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

const statusFailure = (h: H, thread: CommentThread, input: ThreadViewInput) =>
  Option.flatMap(statusChangeOf(input.statusChanges, thread.id), (change) =>
    StatusChanges.match(change, {
      Resolving: () => Option.none(),
      Reopening: () => Option.none(),
      Failed: ({ problem }) =>
        Option.some(
          StatusText(h, {
            text: translateWith(input.i18n, copy.statusFailed, {
              reason: input.i18n._(problemCopy[problem]),
            }),
            tone: "Problem",
          }),
        ),
    }),
  ).pipe(Option.getOrNull);

/**
 * A thread's card: its quote, comments, Resolve or Reopen, and a reply composer while it is
 * open. `maybeOnSelect` makes the card pick the thread, as the list of all threads does.
 */
export const ThreadView = (
  h: H,
  thread: CommentThread,
  input: ThreadViewInput,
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
    comments: thread.comments.map((comment) => threadComment(comment, input.i18n)),
    maybeStatus: replyingStatus(thread, input.i18n),
    footer: [
      statusFailure(h, thread, input),
      ...(isOpen(thread) ? ReplyView(h, thread.id, input) : []),
    ],
    maybeOnSelect,
  }).key(thread.id);
