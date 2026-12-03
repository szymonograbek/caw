import { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { Effect, Layer, Option, Schema, String } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component } from "effect/ui";
import { Html, HtmlCommand } from "effect/ui/html";
import { LiveChat } from "#queries/LiveChat";
import { CawApi } from "../../../services/CawApi.ts";
import {
  ChatEvents,
  ChatMessage,
  ChatModel,
  ChatNotice,
  ChatProps,
  Outbox,
  SessionCommand,
  SessionRequest,
} from "./chatModel.ts";
import { chatScreen, freshChat } from "./chatScreen.ts";
import { ChatView } from "./ChatView.ts";

export const transcriptEnd = Html.ref("transcriptEnd", "div");

export class PostMessage extends Command.Service<PostMessage>()("chat/PostMessage", {
  args: { agentId: AgentId, text: Schema.String },
  success: ChatMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* CawApi;

      return ({ agentId, text }) =>
        api.post(agentId, text).pipe(
          Effect.match({
            onSuccess: () => ChatMessage.SucceededPostMessage({ agentId }),
            onFailure: ({ problem }) => ChatMessage.FailedPostMessage({ agentId, text, problem }),
          }),
        );
    }),
  );
}

export class RunSessionCommand extends Command.Service<RunSessionCommand>()(
  "chat/RunSessionCommand",
  { args: { agentId: AgentId, command: SessionCommand }, success: ChatMessage },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* CawApi;

      return ({ agentId, command }) =>
        api.command(agentId, command).pipe(
          Effect.match({
            onSuccess: (text) => ChatMessage.SucceededSessionCommand({ agentId, text }),
            onFailure: ({ problem }) => ChatMessage.FailedSessionCommand({ agentId, problem }),
          }),
        );
    }),
  );
}

export class ReloadChat extends Command.Service<ReloadChat>()("chat/ReloadChat", {
  args: { agentId: AgentId },
  invalidates: ({ agentId }) => [LiveChat.entry({ agentId })],
}) {
  static readonly layer = this.toLayer(() => Effect.void);
}

const scrollToNewest = () =>
  HtmlCommand.ScrollIntoView.make({ ref: transcriptEnd, options: { block: "end" } }).pipe(
    Command.asNoop,
  );

export const ChatNoDeps = Html.component({
  name: "Chat",
  props: ChatProps,
  model: ChatModel,
  message: ChatMessage,
  events: ChatEvents,
  queries: {
    transcript: {
      query: LiveChat,
      args: ({ props }) => ({ agentId: props.agentId }),
      onChange: (result) =>
        AsyncResult.isSuccess(result) ? ChatMessage.ChangedTranscript() : undefined,
    },
  },
}).make({
  init: ($) => freshChat($.props),
  update: ($, message) => {
    const { props, model } = chatScreen($.model, $.props, $.queries.transcript);
    const { agentId } = props;
    const isOnScreen = (from: AgentId) => from === agentId;

    const runSessionCommand = (command: typeof SessionCommand.Type) =>
      SessionRequest.guards.Running(model.sessionRequest)
        ? $.set(model)
        : $.set({
            ...model,
            sessionRequest: SessionRequest.Running({ command }),
            maybeNotice: Option.none(),
          }).run(RunSessionCommand.make({ agentId, command }));

    const finishSessionCommand = (from: AgentId, notice: ChatNotice) =>
      $.set(
        isOnScreen(from)
          ? { ...model, sessionRequest: SessionRequest.None(), maybeNotice: Option.some(notice) }
          : model,
      );

    return ChatMessage.match(message, {
      UpdatedDraft: ({ value }) => $.set({ ...model, draft: value }),
      SubmittedDraft: () => {
        const text = String.trim(model.draft);

        if (String.isEmpty(text) || Outbox.guards.Posting(model.outbox)) {
          return $.set(model);
        }

        return $.set({
          ...model,
          draft: "",
          outbox: Outbox.Posting({ text }),
          maybeNotice: Option.none(),
        }).run(PostMessage.make({ agentId, text }));
      },
      SucceededPostMessage: ({ agentId: from }) =>
        $.set(isOnScreen(from) ? { ...model, outbox: Outbox.Empty() } : model),
      FailedPostMessage: ({ agentId: from, text, problem }) =>
        $.set(
          isOnScreen(from)
            ? {
                ...model,
                draft: String.isEmpty(model.draft) ? text : model.draft,
                outbox: Outbox.Empty(),
                maybeNotice: Option.some(ChatNotice.PostFailed({ problem })),
              }
            : model,
        ),
      ClickedStop: () => runSessionCommand("stop"),
      ClickedNewSession: () => runSessionCommand("new"),
      SucceededSessionCommand: ({ agentId: from, text }) =>
        finishSessionCommand(from, ChatNotice.Answered({ text })),
      FailedSessionCommand: ({ agentId: from, problem }) =>
        finishSessionCommand(from, ChatNotice.CommandFailed({ problem })),
      ClickedDismissNotice: () => $.set({ ...model, maybeNotice: Option.none() }),
      ClickedClose: () => $.set(model).emit(ChatEvents.RequestedClose()),
      ClickedRetryLoad: () => $.set(model).run(ReloadChat.make({ agentId })),
      ChangedTranscript: () => $.set(model).run(scrollToNewest()),
    });
  },
  view: (h, model) =>
    ChatView(h, { ...chatScreen(model, h.props, h.queries.transcript), endRef: transcriptEnd }),
});

export const Chat = ChatNoDeps.pipe(
  Component.provide(
    Layer.mergeAll(
      LiveChat.layer,
      PostMessage.layer,
      RunSessionCommand.layer,
      ReloadChat.layer,
    ).pipe(Layer.provide(CawApi.layer)),
  ),
);
