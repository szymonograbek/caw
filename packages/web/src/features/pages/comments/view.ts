import type { Comment, CommentThread, ThreadId } from "@caw/plugin-web/page-comment";
import { CommentAuthor, ThreadWork } from "@caw/plugin-web/page-comment";
import type { I18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { DateTime, Option } from "effect";
import { Submodel } from "foldkit";
import type { Html, HtmlBuilder } from "foldkit/html";
import { i18nFor } from "../../../i18n/i18n.ts";
import type { Locale } from "../../../i18n/locales.ts";
import { translateWith } from "../../../i18n/translate.ts";
import { problemCopy } from "../../../runtime/api-problem.ts";
import { avatar } from "../../../ui/avatar.ts";
import { boardSection } from "../../../ui/board.ts";
import { button } from "../../../ui/button.ts";
import { commentThread } from "../../../ui/comment-thread.ts";
import type { ThreadComment } from "../../../ui/comment-thread.ts";
import { composer } from "../../../ui/composer.ts";
import { disclosureSection } from "../../../ui/disclosure-section.ts";
import { hintText } from "../../../ui/hint-text.ts";
import { markdownView } from "../../../ui/markdown/markdown-view.ts";
import { parseMarkdown } from "../../../ui/markdown/markdown.ts";
import { actionNotice } from "../../../ui/notice.ts";
import { statusText } from "../../../ui/status-text.ts";
import { toolbar } from "../../../ui/toolbar.ts";
import type { AgentGround } from "../agent-avatar.ts";
import { agentAvatarItem } from "../agent-avatar.ts";
import { composerFieldId, threadElementId } from "./command.ts";
import { Message } from "./message.ts";
import type { Model } from "./model.ts";
import { Composer, isOpen, replyOf, Send, StatusChange, statusChangeOf, Threads } from "./model.ts";

const copy = {
  title: msg`Comments`,
  emptyHint: msg`Select text in the page and choose Comment to ask an agent about it.`,
  loadFailed: msg({ message: "The comments did not load. {reason}" }),
  retry: msg`Try again`,
  newComment: msg`New comment`,
  composerLabel: msg`Comment on the selected text`,
  composerPlaceholder: msg`Add a comment`,
  send: msg`Comment`,
  cancel: msg`Cancel`,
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

/** View inputs reach the runtime as data, so the view looks up its `I18n` from the locale. */
export type ViewInputs = Readonly<{ locale: Locale; grounds: ReadonlyArray<AgentGround> }>;

type Context = ViewInputs & Readonly<{ i18n: I18n }>;

/** How much of a quote names its thread for people who cannot see it. */
const labelQuoteLength = 60;

const shortQuote = (quote: string) => {
  const characters = Array.from(quote);

  return characters.length <= labelQuoteLength
    ? quote
    : `${characters.slice(0, labelQuoteLength).join("")}…`;
};

const authorName = (comment: Comment, context: Context) =>
  CommentAuthor.match(comment.author, {
    Person: () => context.i18n._(copy.you),
    Agent: ({ agentName }) => agentName,
  });

const commentView = (
  comment: Comment,
  context: Context,
  h: HtmlBuilder<Message>,
): ThreadComment => {
  const name = authorName(comment, context);
  const when = DateTime.toDateUtc(comment.at);

  return {
    id: comment.id,
    author: name,
    maybeFace: CommentAuthor.match(comment.author, {
      Person: () => Option.none(),
      Agent: ({ agentId }) =>
        Option.some(avatar(agentAvatarItem(agentId, name, context.grounds), h)),
    }),
    time: context.i18n.date(when, { dateStyle: "medium", timeStyle: "short" }),
    dateTime: DateTime.formatIso(comment.at),
    // Agents write Markdown; what the person typed shows as typed.
    body: CommentAuthor.match(comment.author, {
      Person: () => ({ _tag: "Plain" as const, text: comment.text }),
      Agent: () => ({ _tag: "Rich" as const, html: markdownView(parseMarkdown(comment.text), h) }),
    }),
  };
};

const replyingView = (thread: CommentThread, context: Context) =>
  ThreadWork.match(thread.work, {
    Idle: () => Option.none(),
    Replying: ({ agentName }) =>
      Option.some(translateWith(context.i18n, copy.replying, { name: agentName })),
  });

const problemNotice = (
  text: string,
  actionLabel: string,
  onAction: Message,
  h: HtmlBuilder<Message>,
) => actionNotice({ text, tone: "Problem", actionLabel, onAction }, h);

const replyView = (model: Model, threadId: ThreadId, context: Context, h: HtmlBuilder<Message>) => {
  const maybeReply = replyOf(model, threadId);
  const text = Option.match(maybeReply, { onNone: () => "", onSome: (reply) => reply.text });
  const send = Option.match(maybeReply, { onNone: () => Send.Writing(), onSome: (r) => r.send });

  return [
    composer(
      {
        id: `${threadElementId(threadId)}-reply`,
        label: context.i18n._(copy.replyLabel),
        placeholder: context.i18n._(copy.replyPlaceholder),
        value: text,
        onInput: (value) => Message.UpdatedReply({ threadId, value }),
        onSubmit: Message.SubmittedReply({ threadId }),
        action: "Send",
        actionLabel: context.i18n._(copy.sendReply),
        onAction: Message.SubmittedReply({ threadId }),
        isActionEnabled: !Send.guards.Sending(send) && text.trim().length > 0,
      },
      h,
    ),
    ...Send.match(send, {
      Writing: () => [],
      Sending: () => [],
      Failed: ({ problem }) => [
        problemNotice(
          translateWith(context.i18n, copy.replyFailed, {
            reason: context.i18n._(problemCopy[problem]),
          }),
          context.i18n._(copy.sendAgain),
          Message.SubmittedReply({ threadId }),
          h,
        ),
      ],
    }),
  ];
};

/** Resolve or Reopen, which waits while the change is on its way. */
const statusAction = (
  model: Model,
  thread: CommentThread,
  context: Context,
  h: HtmlBuilder<Message>,
) => {
  const maybeChange = statusChangeOf(model, thread.id);

  const pendingLabel = Option.flatMap(maybeChange, (change) =>
    StatusChange.match(change, {
      Resolving: () => Option.some(context.i18n._(copy.resolving)),
      Reopening: () => Option.some(context.i18n._(copy.reopening)),
      Failed: () => Option.none(),
    }),
  );

  const action = isOpen(thread)
    ? { label: copy.resolve, onClick: Message.ClickedResolve({ threadId: thread.id }) }
    : { label: copy.reopen, onClick: Message.ClickedReopen({ threadId: thread.id }) };

  const failure = Option.flatMap(maybeChange, (change) =>
    StatusChange.match(change, {
      Resolving: () => Option.none(),
      Reopening: () => Option.none(),
      Failed: ({ problem }) =>
        Option.some(
          statusText(
            {
              text: translateWith(context.i18n, copy.statusFailed, {
                reason: context.i18n._(problemCopy[problem]),
              }),
              tone: "Problem",
            },
            h,
          ),
        ),
    }),
  );

  return [
    toolbar(
      [
        button(
          {
            label: Option.getOrElse(pendingLabel, () => context.i18n._(action.label)),
            variant: "Ghost",
            onClick: action.onClick,
            isDisabled: Option.isSome(pendingLabel),
            maybeIcon: Option.none(),
            isWide: false,
          },
          h,
        ),
      ],
      h,
    ),
    ...Option.toArray(failure),
  ];
};

const threadView = (
  model: Model,
  thread: CommentThread,
  context: Context,
  h: HtmlBuilder<Message>,
) => {
  const isDetached = model.detached.includes(thread.id);

  return commentThread(
    {
      id: threadElementId(thread.id),
      label: translateWith(context.i18n, copy.threadLabel, {
        quote: shortQuote(thread.anchor.quote),
      }),
      quote: thread.anchor.quote,
      isSelected: Option.exists(model.maybeSelected, (id) => id === thread.id),
      maybeNote: isDetached ? Option.some(context.i18n._(copy.detached)) : Option.none(),
      comments: thread.comments.map((comment) => commentView(comment, context, h)),
      maybeStatus: replyingView(thread, context),
      footer: isOpen(thread)
        ? [...replyView(model, thread.id, context, h), ...statusAction(model, thread, context, h)]
        : statusAction(model, thread, context, h),
      maybeOnSelect: Option.some(Message.ClickedThread({ threadId: thread.id })),
    },
    h,
  );
};

const composerView = (model: Model, context: Context, h: HtmlBuilder<Message>): Array<Html> =>
  Composer.match(model.composer, {
    Closed: () => [],
    Open: ({ anchor, text, send }) => [
      commentThread(
        {
          id: "comment-composer-card",
          label: context.i18n._(copy.newComment),
          quote: anchor.quote,
          isSelected: true,
          maybeNote: Option.none(),
          comments: [],
          maybeStatus: Send.guards.Sending(send)
            ? Option.some(context.i18n._(copy.sending))
            : Option.none(),
          footer: [
            composer(
              {
                id: composerFieldId,
                label: context.i18n._(copy.composerLabel),
                placeholder: context.i18n._(copy.composerPlaceholder),
                value: text,
                onInput: (value) => Message.UpdatedComment({ value }),
                onSubmit: Message.SubmittedComment(),
                action: "Send",
                actionLabel: context.i18n._(copy.send),
                onAction: Message.SubmittedComment(),
                isActionEnabled: !Send.guards.Sending(send) && text.trim().length > 0,
              },
              h,
            ),
            ...Send.match(send, {
              Writing: () => [],
              Sending: () => [],
              Failed: ({ problem }) => [
                problemNotice(
                  translateWith(context.i18n, copy.sendFailed, {
                    reason: context.i18n._(problemCopy[problem]),
                  }),
                  context.i18n._(copy.sendAgain),
                  Message.SubmittedComment(),
                  h,
                ),
              ],
            }),
            toolbar(
              [
                button(
                  {
                    label: context.i18n._(copy.cancel),
                    variant: "Ghost",
                    onClick: Message.ClickedCancelComment(),
                    isDisabled: Send.guards.Sending(send),
                    maybeIcon: Option.none(),
                    isWide: false,
                  },
                  h,
                ),
              ],
              h,
            ),
          ],
          maybeOnSelect: Option.none(),
        },
        h,
      ),
    ],
  });

const loadedView = (
  model: Model,
  threads: ReadonlyArray<CommentThread>,
  context: Context,
  h: HtmlBuilder<Message>,
): Array<Html> => {
  const open = threads.filter(isOpen);
  const resolved = threads.filter((thread) => !isOpen(thread));
  const isEmpty = open.length === 0 && Composer.guards.Closed(model.composer);

  return [
    ...(isEmpty ? [hintText(context.i18n._(copy.emptyHint), h)] : []),
    ...open.map((thread) => threadView(model, thread, context, h)),
    ...(resolved.length === 0
      ? []
      : [
          disclosureSection(
            {
              id: "resolved-comments",
              title: translateWith(context.i18n, copy.resolved, {
                count: context.i18n.number(resolved.length),
              }),
              isOpen: model.resolvedList === "Expanded",
              onToggle: (isExpanded) => Message.ToggledResolved({ isOpen: isExpanded }),
              children: resolved.map((thread) => threadView(model, thread, context, h)),
            },
            h,
          ),
        ]),
  ];
};

/** The Page's comments: a new one being written, the open threads, then the resolved ones. */
export const view = Submodel.defineView<Model, Message, ViewInputs>((model, viewInputs, h) => {
  const context: Context = { ...viewInputs, i18n: i18nFor(viewInputs.locale) };

  return boardSection(
    {
      title: context.i18n._(copy.title),
      children: [
        ...composerView(model, context, h),
        ...Threads.match(model.threads, {
          // Nothing shows while the threads load, so a quick load never flashes a placeholder.
          Loading: (): Array<Html> => [],
          Failed: ({ problem }) => [
            problemNotice(
              translateWith(context.i18n, copy.loadFailed, {
                reason: context.i18n._(problemCopy[problem]),
              }),
              context.i18n._(copy.retry),
              Message.ClickedRetryLoadThreads(),
              h,
            ),
          ],
          Loaded: ({ threads }) => loadedView(model, threads, context, h),
        }),
      ],
    },
    h,
  );
});
