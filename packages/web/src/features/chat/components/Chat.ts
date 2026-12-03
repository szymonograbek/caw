import { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { Effect, Layer, Option, Schema, String } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component } from "effect/ui";
import { Html, HtmlCommand } from "effect/ui/html";
import { loadStateOf } from "#domain/loadState";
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
            onSuccess: () => ChatMessage.SucceededPostMessage(),
            onFailure: ({ problem }) => ChatMessage.FailedPostMessage({ text, problem }),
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
            onSuccess: (text) => ChatMessage.SucceededSessionCommand({ text }),
            onFailure: ({ problem }) => ChatMessage.FailedSessionCommand({ problem }),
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
  init: ($) => ({
    draft: $.props.initialDraft,
    outbox: Outbox.Empty(),
    sessionRequest: SessionRequest.None(),
    maybeNotice: Option.none(),
  }),
  update: ($, message) => {
    const runSessionCommand = (command: typeof SessionCommand.Type) =>
      SessionRequest.guards.Running($.model.sessionRequest)
        ? $.model
        : $.evolve({
            sessionRequest: () => SessionRequest.Running({ command }),
            maybeNotice: () => Option.none(),
          }).run(RunSessionCommand.make({ agentId: $.props.agentId, command }));

    const finishSessionCommand = (notice: ChatNotice) =>
      $.evolve({
        sessionRequest: () => SessionRequest.None(),
        maybeNotice: () => Option.some(notice),
      });

    return ChatMessage.match(message, {
      UpdatedDraft: ({ value }) => $.evolve({ draft: () => value }),
      SubmittedDraft: () => {
        const text = String.trim($.model.draft);

        if (String.isEmpty(text) || Outbox.guards.Posting($.model.outbox)) {
          return $.model;
        }

        return $.evolve({
          draft: () => "",
          outbox: () => Outbox.Posting({ text }),
          maybeNotice: () => Option.none(),
        }).run(PostMessage.make({ agentId: $.props.agentId, text }));
      },
      SucceededPostMessage: () => $.evolve({ outbox: () => Outbox.Empty() }),
      FailedPostMessage: ({ text, problem }) =>
        $.evolve({
          draft: (draft) => (String.isEmpty(draft) ? text : draft),
          outbox: () => Outbox.Empty(),
          maybeNotice: () => Option.some(ChatNotice.PostFailed({ problem })),
        }),
      ClickedStop: () => runSessionCommand("stop"),
      ClickedNewSession: () => runSessionCommand("new"),
      SucceededSessionCommand: ({ text }) => finishSessionCommand(ChatNotice.Answered({ text })),
      FailedSessionCommand: ({ problem }) =>
        finishSessionCommand(ChatNotice.CommandFailed({ problem })),
      ClickedDismissNotice: () => $.evolve({ maybeNotice: () => Option.none() }),
      ClickedClose: () => $.emit(ChatEvents.RequestedClose()),
      ClickedRetryLoad: () => $.run(ReloadChat.make({ agentId: $.props.agentId })),
      ChangedTranscript: () => $.run(scrollToNewest()),
    });
  },
  view: (h, model) =>
    ChatView(h, {
      props: h.props,
      model,
      transcript: loadStateOf(h.queries.transcript),
      endRef: transcriptEnd,
    }),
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
