import type { WebMessage } from "@caw/plugin-web/web-message";
import type { I18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { Array, Option, Schema, String } from "effect";
import { defineTaggedUnion } from "foldkit/schema";
import { Submodel } from "foldkit";
import type { Html, HtmlBuilder } from "foldkit/html";
import { createKeyedLazy } from "foldkit/html";
import { i18nFor } from "../../i18n/i18n.ts";
import type { Locale } from "../../i18n/locales.ts";
import { translateWith } from "../../i18n/translate.ts";
import { problemCopy } from "../../runtime/api-problem.ts";
import { activity } from "../../ui/activity.ts";
import { agentReply } from "../../ui/agent-reply.ts";
import { crow } from "../../ui/crow.ts";
import type { CrowGround } from "../../ui/crow.ts";
import { button, iconButton, iconLink } from "../../ui/button.ts";
import { sheetHeader } from "../../ui/sheet-header.ts";
import { centeredPage, dockedChat } from "../../ui/chat-layout.ts";
import { composer } from "../../ui/composer.ts";
import { hero } from "../../ui/hero.ts";
import { notice } from "../../ui/notice.ts";
import { personBubble } from "../../ui/person-bubble.ts";
import { skeleton } from "../../ui/skeleton.ts";
import { topBar } from "../../ui/top-bar.ts";
import { transcriptEndId } from "./command.ts";
import { Message } from "./message.ts";
import type { Conversation, Model } from "./model.ts";
import { Connection, Notice, Outbox, Page, SessionRequest, Turn } from "./model.ts";

const copy = {
  greeting: msg({ message: "Hi, I'm {name}." }),
  invitation: msg`Ask a question or hand me a task. I keep my memory between sessions.`,
  composerLabel: msg({ message: "Message {name}" }),
  composerPlaceholder: msg`How can I help?`,
  send: msg`Send`,
  stop: msg`Stop`,
  newSession: msg`New session`,
  close: msg`Close chat`,
  openFull: msg`Open full chat`,
  working: msg({ message: "{name} is working" }),
  tools: msg`Tools used in this turn`,
  you: msg`You`,
  reconnecting: msg`Reconnecting…`,
  loading: msg`Loading messages`,
  loadFailed: msg`This chat did not open`,
  retry: msg`Try again`,
  dismiss: msg`Dismiss`,
  notSent: msg({ message: "Your message was not sent. {reason}" }),
  commandFailed: msg({ message: "That did not work. {reason}" }),
};

/**
 * Where the chat shows: as the whole page, or as a sheet over another page,
 * with a link to the whole-page chat at `fullHref`.
 */
export const Placement = defineTaggedUnion({
  Full: {},
  Sheet: { fullHref: Schema.String },
});

export type Placement = typeof Placement.Type;

/** View inputs reach the runtime as data, so the view looks up its `I18n` from the locale itself. */
export type ViewInputs = Readonly<{
  placement: Placement;
  locale: Locale;
  agentName: string;
  /** Replaces the generic invitation under the greeting. */
  maybeAgentDescription: Option.Option<string>;
  ground: CrowGround;
}>;

type Context = Readonly<{
  placement: Placement;
  i18n: I18n;
  agentName: string;
  maybeAgentDescription: Option.Option<string>;
  ground: CrowGround;
}>;

const lazyReply = createKeyedLazy();

const header = (model: Model, inputs: Context, h: HtmlBuilder<Message>) => {
  const { i18n, agentName } = inputs;

  const maybeConversation = Page.match(model.page, {
    Opening: () => Option.none<Conversation>(),
    Loading: () => Option.none<Conversation>(),
    Failed: () => Option.none<Conversation>(),
    Open: ({ conversation }) => Option.some(conversation),
  });

  const isRunningCommand = Option.exists(maybeConversation, (conversation) =>
    SessionRequest.guards.Running(conversation.sessionRequest),
  );

  const maybeStatus = Option.flatMap(maybeConversation, (conversation) =>
    Connection.guards.Lost(conversation.connection)
      ? Option.some(i18n._(copy.reconnecting))
      : Option.none(),
  );

  const newSession = button(
    {
      label: i18n._(copy.newSession),
      variant: "Ghost",
      onClick: Message.ClickedNewSession(),
      isDisabled: Option.isNone(maybeConversation) || isRunningCommand,
      maybeIcon: Option.some("newSession"),
      isWide: false,
    },
    h,
  );

  return Placement.match(inputs.placement, {
    Full: () => topBar({ title: agentName, maybeStatus, actions: [newSession] }, h),
    Sheet: ({ fullHref }) =>
      sheetHeader(
        {
          face: crow({ ground: inputs.ground, size: "Small", isCalling: false }, h),
          title: agentName,
          maybeSubtitle: inputs.maybeAgentDescription,
          maybeStatus,
          actions: [
            iconButton(
              {
                label: i18n._(copy.newSession),
                icon: "newSession",
                onClick: Message.ClickedNewSession(),
                isDisabled: Option.isNone(maybeConversation) || isRunningCommand,
                variant: "Ghost",
              },
              h,
            ),
            iconLink({ label: i18n._(copy.openFull), icon: "expand", href: fullHref }, h),
            iconButton(
              {
                label: i18n._(copy.close),
                icon: "close",
                onClick: Message.ClickedClose(),
                isDisabled: false,
                variant: "Ghost",
              },
              h,
            ),
          ],
        },
        h,
      ),
  });
};

const noticeText = (i18n: I18n, shown: Notice) =>
  Notice.match(shown, {
    Answered: ({ text }) => text,
    PostFailed: ({ problem }) =>
      translateWith(i18n, copy.notSent, { reason: i18n._(problemCopy[problem]) }),
    CommandFailed: ({ problem }) =>
      translateWith(i18n, copy.commandFailed, { reason: i18n._(problemCopy[problem]) }),
  });

const noticeView = (conversation: Conversation, i18n: I18n, h: HtmlBuilder<Message>) =>
  Option.match(conversation.maybeNotice, {
    onNone: () => [],
    onSome: (shown) => [
      notice(
        {
          text: noticeText(i18n, shown),
          tone: Notice.guards.Answered(shown) ? "Info" : "Problem",
          dismissLabel: i18n._(copy.dismiss),
          onDismiss: Message.ClickedDismissNotice(),
        },
        h,
      ),
    ],
  });

const composerView = (conversation: Conversation, inputs: Context, h: HtmlBuilder<Message>) => {
  const { i18n, agentName } = inputs;
  const isWorking = Turn.guards.Working(conversation.turn);

  const canSend =
    String.isNonEmpty(String.trim(conversation.draft)) && Outbox.guards.Empty(conversation.outbox);

  return composer(
    {
      id: "composer",
      label: translateWith(i18n, copy.composerLabel, { name: agentName }),
      placeholder: i18n._(copy.composerPlaceholder),
      value: conversation.draft,
      onInput: (value) => Message.UpdatedDraft({ value }),
      onSubmit: Message.SubmittedDraft(),
      action: isWorking ? "Stop" : "Send",
      actionLabel: i18n._(isWorking ? copy.stop : copy.send),
      onAction: isWorking ? Message.ClickedStop() : Message.SubmittedDraft(),
      isActionEnabled: isWorking
        ? SessionRequest.guards.None(conversation.sessionRequest)
        : canSend,
    },
    h,
  );
};

const replyView = (text: string, ground: CrowGround, h: HtmlBuilder<Message>) =>
  agentReply(text, crow({ ground, size: "Small", isCalling: false }, h), h);

const messageView = (message: WebMessage, inputs: Context, h: HtmlBuilder<Message>) =>
  message.role === "person"
    ? personBubble({ label: inputs.i18n._(copy.you), text: message.text }, h)
    : lazyReply(message.id, replyView, [message.text, inputs.ground, h]);

const activityView = (conversation: Conversation, inputs: Context, h: HtmlBuilder<Message>) =>
  Turn.match(conversation.turn, {
    Idle: () => [],
    Working: ({ toolCalls }) => [
      activity(
        {
          label: translateWith(inputs.i18n, copy.working, { name: inputs.agentName }),
          toolsLabel: inputs.i18n._(copy.tools),
          face: crow({ ground: inputs.ground, size: "Small", isCalling: true }, h),
          tools: toolCalls,
        },
        h,
      ),
    ],
  });

/** Nothing said yet and nothing happening: the greeting, with the composer in the middle. */
const isBlank = (conversation: Conversation) =>
  Array.isReadonlyArrayEmpty(conversation.messages) && Turn.guards.Idle(conversation.turn);

const conversationView = (
  model: Model,
  conversation: Conversation,
  inputs: Context,
  h: HtmlBuilder<Message>,
): Html => {
  if (isBlank(conversation)) {
    return centeredPage(
      {
        maybeHeader: Option.some(header(model, inputs, h)),
        content: hero(
          {
            art: crow({ ground: inputs.ground, size: "Large", isCalling: false }, h),
            title: translateWith(inputs.i18n, copy.greeting, { name: inputs.agentName }),
            subtitle: Option.getOrElse(inputs.maybeAgentDescription, () =>
              inputs.i18n._(copy.invitation),
            ),
            content: [
              ...noticeView(conversation, inputs.i18n, h),
              composerView(conversation, inputs, h),
            ],
          },
          h,
        ),
      },
      h,
    );
  }

  return dockedChat(
    {
      header: header(model, inputs, h),
      transcript: [
        ...conversation.messages.map((message) =>
          h.keyed("div")(message.id, [], [messageView(message, inputs, h)]),
        ),
        ...activityView(conversation, inputs, h),
      ],
      endId: transcriptEndId,
      footer: [...noticeView(conversation, inputs.i18n, h), composerView(conversation, inputs, h)],
    },
    h,
  );
};

export const view = Submodel.defineView<Model, Message, ViewInputs>((model, viewInputs, h) => {
  const inputs: Context = {
    placement: viewInputs.placement,
    i18n: i18nFor(viewInputs.locale),
    agentName: viewInputs.agentName,
    maybeAgentDescription: viewInputs.maybeAgentDescription,
    ground: viewInputs.ground,
  };

  return Page.match(model.page, {
    Opening: () =>
      dockedChat(
        { header: header(model, inputs, h), transcript: [], endId: transcriptEndId, footer: [] },
        h,
      ),
    Loading: () =>
      dockedChat(
        {
          header: header(model, inputs, h),
          transcript: [skeleton({ label: inputs.i18n._(copy.loading), rows: 3 }, h)],
          endId: transcriptEndId,
          footer: [],
        },
        h,
      ),
    Failed: ({ problem }) =>
      centeredPage(
        {
          maybeHeader: Option.some(header(model, inputs, h)),
          content: hero(
            {
              art: crow({ ground: inputs.ground, size: "Large", isCalling: false }, h),
              title: inputs.i18n._(copy.loadFailed),
              subtitle: inputs.i18n._(problemCopy[problem]),
              content: [
                button(
                  {
                    label: inputs.i18n._(copy.retry),
                    variant: "Secondary",
                    onClick: Message.ClickedRetryLoad(),
                    isDisabled: false,
                    maybeIcon: Option.some("retry"),
                    isWide: false,
                  },
                  h,
                ),
              ],
            },
            h,
          ),
        },
        h,
      ),
    Open: ({ conversation }) => conversationView(model, conversation, inputs, h),
  });
});
