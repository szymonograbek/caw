import type { WebMessage } from "@caw/plugin-web/web-message";
import type { I18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { Option, String } from "effect";
import type { Renderer } from "effect/ui";
import type { Html } from "effect/ui/html";
import { Activity } from "#components/Activity";
import { AgentReply } from "#components/AgentReply";
import { Button, IconButton, IconLink } from "#components/Button";
import { CenteredPage, DockedChat } from "#components/ChatLayout";
import { Composer } from "#components/Composer";
import { Crow } from "#components/Crow";
import type { CrowGround } from "#components/Crow";
import { Hero } from "#components/Hero";
import { Notice } from "#components/Notice";
import { PersonBubble } from "#components/PersonBubble";
import { SheetHeader } from "#components/SheetHeader";
import { GraceSkeleton } from "#components/Skeleton";
import { TopBar } from "#components/TopBar";
import { problemCopy } from "#domain/apiProblem";
import { LoadState } from "#domain/loadState";
import { i18nFor } from "../../../i18n/i18n.ts";
import { translateWith } from "../../../i18n/translate.ts";
import type { Transcript } from "../domain/transcript.ts";
import { Connection, isBlank, Turn } from "../domain/transcript.ts";
import type { ChatModel, ChatProps } from "./chatModel.ts";
import { ChatMessage, ChatNotice, ChatPlacement, Outbox, SessionRequest } from "./chatModel.ts";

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

type H = Html.H<ChatMessage>;

type Context = Readonly<{ props: ChatProps; model: ChatModel; i18n: I18n }>;

const face = (h: H, ground: CrowGround, isCalling: boolean) =>
  Crow(h, { ground, size: "Small", isCalling });

const header = (h: H, context: Context, maybeTranscript: Option.Option<Transcript>) => {
  const { props, model, i18n } = context;
  // A new session only helps once this one has something in it, so the button
  // stays hidden while the history loads and on the empty greeting.
  const canStartNewSession = Option.exists(maybeTranscript, (transcript) => !isBlank(transcript));
  const isRunningCommand = SessionRequest.guards.Running(model.sessionRequest);

  const maybeStatus = Option.flatMap(maybeTranscript, (transcript) =>
    Connection.guards.Lost(transcript.connection)
      ? Option.some(i18n._(copy.reconnecting))
      : Option.none(),
  );

  return ChatPlacement.match(props.placement, {
    Full: () =>
      TopBar(h, {
        title: props.agentName,
        maybeStatus,
        actions: canStartNewSession
          ? [
              Button(h, {
                label: i18n._(copy.newSession),
                variant: "Ghost",
                onPress: ChatMessage.ClickedNewSession(),
                isDisabled: isRunningCommand,
                maybeIcon: Option.some("newSession"),
                isWide: false,
              }),
            ]
          : [],
      }),
    Sheet: ({ fullHref }) =>
      SheetHeader(h, {
        face: face(h, props.ground, false),
        title: props.agentName,
        maybeSubtitle: props.maybeDescription,
        maybeStatus,
        actions: [
          canStartNewSession
            ? IconButton(h, {
                label: i18n._(copy.newSession),
                icon: "newSession",
                onPress: ChatMessage.ClickedNewSession(),
                isDisabled: isRunningCommand,
                variant: "Ghost",
              })
            : null,
          IconLink(h, { label: i18n._(copy.openFull), icon: "expand", href: fullHref }),
          IconButton(h, {
            label: i18n._(copy.close),
            icon: "close",
            onPress: ChatMessage.ClickedClose(),
            isDisabled: false,
            variant: "Ghost",
          }),
        ],
      }),
  });
};

const noticeText = (i18n: I18n, shown: ChatNotice) =>
  ChatNotice.match(shown, {
    Answered: ({ text }) => text,
    PostFailed: ({ problem }) =>
      translateWith(i18n, copy.notSent, { reason: i18n._(problemCopy[problem]) }),
    CommandFailed: ({ problem }) =>
      translateWith(i18n, copy.commandFailed, { reason: i18n._(problemCopy[problem]) }),
  });

const noticeView = (h: H, { model, i18n }: Context) =>
  Option.match(model.maybeNotice, {
    onNone: () => null,
    onSome: (shown) =>
      Notice(h, {
        text: noticeText(i18n, shown),
        tone: ChatNotice.guards.Answered(shown) ? "Info" : "Problem",
        dismissLabel: i18n._(copy.dismiss),
        onDismiss: ChatMessage.ClickedDismissNotice(),
      }),
  });

const composerView = (h: H, { props, model, i18n }: Context, transcript: Transcript) => {
  const isWorking = Turn.guards.Working(transcript.turn);
  const canSend = String.isNonEmpty(String.trim(model.draft)) && Outbox.guards.Empty(model.outbox);

  return Composer(h, {
    key: "composer",
    maybeRef: Option.none(),
    label: translateWith(i18n, copy.composerLabel, { name: props.agentName }),
    placeholder: i18n._(copy.composerPlaceholder),
    value: model.draft,
    onInput: (value) => ChatMessage.UpdatedDraft({ value }),
    onSubmit: ChatMessage.SubmittedDraft(),
    action: isWorking ? "Stop" : "Send",
    actionLabel: i18n._(isWorking ? copy.stop : copy.send),
    onAction: isWorking ? ChatMessage.ClickedStop() : ChatMessage.SubmittedDraft(),
    isActionEnabled: isWorking ? SessionRequest.guards.None(model.sessionRequest) : canSend,
  });
};

const replyView = (h: H, message: WebMessage, ground: CrowGround) =>
  AgentReply(h, { text: message.text, face: face(h, ground, false) });

const messageView = (h: H, { props, i18n }: Context, message: WebMessage) =>
  h.div
    .key(message.id)
    .children(
      message.role === "person"
        ? PersonBubble(h, { label: i18n._(copy.you), text: message.text })
        : h.lazy(replyView, message, props.ground),
    );

const activityView = (h: H, { props, i18n }: Context, transcript: Transcript) =>
  Turn.match(transcript.turn, {
    Idle: () => null,
    Working: ({ toolCalls }) =>
      Activity(h, {
        label: translateWith(i18n, copy.working, { name: props.agentName }),
        toolsLabel: i18n._(copy.tools),
        face: face(h, props.ground, true),
        tools: toolCalls,
      }),
  });

const largeCrow = (h: H, ground: CrowGround) =>
  Crow(h, { ground, size: "Large", isCalling: false });

const transcriptView = (
  h: H,
  context: Context,
  transcript: Transcript,
  endRef: Renderer.Ref<HTMLDivElement>,
) => {
  const { props, i18n } = context;
  const maybeTranscript = Option.some(transcript);

  if (isBlank(transcript)) {
    return CenteredPage(h, {
      header: header(h, context, maybeTranscript),
      content: Hero(h, {
        art: largeCrow(h, props.ground),
        title: translateWith(i18n, copy.greeting, { name: props.agentName }),
        subtitle: Option.getOrElse(props.maybeDescription, () => i18n._(copy.invitation)),
        content: [noticeView(h, context), composerView(h, context, transcript)],
      }),
    });
  }

  return DockedChat(h, {
    header: header(h, context, maybeTranscript),
    transcript: [
      ...transcript.messages.map((message) => messageView(h, context, message)),
      activityView(h, context, transcript),
    ],
    endRef,
    footer: [noticeView(h, context), composerView(h, context, transcript)],
  });
};

export const ChatView = (
  h: H,
  options: {
    readonly props: ChatProps;
    readonly model: ChatModel;
    readonly transcript: LoadState<Transcript>;
    readonly endRef: Renderer.Ref<HTMLDivElement>;
  },
) => {
  const i18n = i18nFor(options.props.locale);
  const context: Context = { props: options.props, model: options.model, i18n };

  return LoadState.$match(options.transcript, {
    Loading: () =>
      DockedChat(h, {
        header: header(h, context, Option.none()),
        transcript: [GraceSkeleton(h, { label: i18n._(copy.loading), rows: 3 })],
        endRef: options.endRef,
        footer: [],
      }),
    Failed: ({ problem }) =>
      CenteredPage(h, {
        header: header(h, context, Option.none()),
        content: Hero(h, {
          art: largeCrow(h, options.props.ground),
          title: i18n._(copy.loadFailed),
          subtitle: i18n._(problemCopy[problem]),
          content: [
            Button(h, {
              label: i18n._(copy.retry),
              variant: "Secondary",
              onPress: ChatMessage.ClickedRetryLoad(),
              isDisabled: false,
              maybeIcon: Option.some("retry"),
              isWide: false,
            }),
          ],
        }),
      }),
    Loaded: ({ value }) => transcriptView(h, context, value, options.endRef),
  });
};
