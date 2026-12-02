import type { Channel, ChannelCommandName, ChannelMessage } from "@gloaming/caw-plugin-sdk/channel";
import { ChannelError, ChannelInput, ConversationPlace } from "@gloaming/caw-plugin-sdk/channel";
import type { Conversation } from "@gloaming/caw-plugin-sdk/conversation";
import { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { ChannelName, ExternalConversationId } from "@gloaming/caw-plugin-sdk/ids";
import type { AgentNotFound } from "@gloaming/caw-plugin-sdk/plugin";
import { Caw } from "@gloaming/caw-plugin-sdk/plugin";
import { Context, Deferred, Effect, Layer, Option, PubSub, Queue, Stream } from "effect";
import { trackToolCalls } from "./tool-calls.ts";
import type { WebMessage } from "./web-message.ts";
import { WebStreamEvent } from "./web-message.ts";
import { WebMessageStore } from "./web-message-store.ts";

const WEB_CHANNEL = ChannelName.make("web");

/** What happened in one Agent's web chat. */
interface ChatEvent {
  readonly agentId: AgentId;
  readonly event: WebStreamEvent;
}

/** Each Agent has one web chat: the Direct place whose external id is the Agent's id. */
const placeOf = (agentId: AgentId) => ExternalConversationId.make(agentId);

const agentOf = (conversation: ExternalConversationId) => AgentId.make(conversation);

/**
 * The web Channel: one continuous, inline chat per Agent, stored in
 * `plugin_web_messages`, plus what the HTTP API does to those chats.
 */
export class WebChat extends Context.Service<
  WebChat,
  {
    readonly channel: Channel;
    /** Stores the person's message and hands it to core. */
    readonly post: (agentId: AgentId, text: string) => Effect.Effect<WebMessage, AgentNotFound>;
    /** Runs `/new` or `/stop` and returns core's answer. */
    readonly command: (
      agentId: AgentId,
      command: ChannelCommandName,
    ) => Effect.Effect<string, AgentNotFound>;
    /** Up to `limit` stored messages after `seq`, oldest first. */
    readonly messages: (
      agentId: AgentId,
      seq: number,
      limit: number,
    ) => Effect.Effect<ReadonlyArray<WebMessage>, AgentNotFound>;
    /** Binds the Agent's web chat, creating its Conversation when new. */
    readonly open: (agentId: AgentId) => Effect.Effect<Conversation, AgentNotFound>;
    /** New messages, typing and tool calls in the Agent's chat, from now on. */
    readonly events: (agentId: AgentId) => Stream.Stream<WebStreamEvent>;
  }
>()("@caw/plugin-web/WebChat") {
  /** `person` names whoever posts through the API. */
  static readonly layer = (person: string) =>
    Layer.effect(
      WebChat,
      Effect.gen(function* () {
        const caw = yield* Caw;
        const store = yield* WebMessageStore;
        const inputs = yield* Queue.unbounded<ChannelInput>();
        const feed = yield* PubSub.unbounded<ChatEvent>();

        const publish = Effect.fn("WebChat.publish")(function* (
          agentId: AgentId,
          event: WebStreamEvent,
        ) {
          yield* PubSub.publish(feed, { agentId, event });
        });

        yield* trackToolCalls(WEB_CHANNEL, publish);

        const toChannelMessage = (message: WebMessage): ChannelMessage => ({
          channel: WEB_CHANNEL,
          conversation: placeOf(message.agentId),
          place: ConversationPlace.Direct(),
          messageId: message.id,
          author:
            message.role === "person" ? { id: person, name: person } : { id: "caw", name: "Caw" },
          text: message.text,
          sentAt: message.at,
          replyTo: Option.none(),
          attachments: [],
        });

        const append = Effect.fn("WebChat.append")(function* (
          agentId: AgentId,
          role: WebMessage["role"],
          text: string,
        ) {
          const message = yield* store.append(agentId, role, text);

          yield* publish(agentId, WebStreamEvent.cases.Message.make({ message }));

          return message;
        });

        const open = (agentId: AgentId) =>
          caw.bindConversation(WEB_CHANNEL, placeOf(agentId), agentId);

        const channel: Channel = {
          name: WEB_CHANNEL,
          markup: "Markdown",
          inputs: Stream.fromQueue(inputs),
          send: (conversation, text) =>
            Effect.map(append(agentOf(conversation), "agent", text), (message) => [message.id]),
          // The router opens threads only off `threaded` Rooms; every web chat is a Direct place.
          openThread: () =>
            Effect.fail(
              new ChannelError({
                channel: WEB_CHANNEL,
                operation: "openThread",
                cause: "The web Channel has no threads",
              }),
            ),
          // A web chat shows no reactions, so there is nothing to keep.
          react: () => Effect.void,
          typing: (conversation) =>
            Effect.acquireRelease(
              publish(agentOf(conversation), WebStreamEvent.cases.Typing.make({ active: true })),
              () =>
                publish(agentOf(conversation), WebStreamEvent.cases.Typing.make({ active: false })),
            ),
          history: (conversation, limit) =>
            Effect.map(store.latest(agentOf(conversation), limit), (messages) =>
              messages.map(toChannelMessage),
            ),
        };

        const post = Effect.fn("WebChat.post")(function* (agentId: AgentId, text: string) {
          yield* open(agentId);

          const message = yield* append(agentId, "person", text);

          yield* Queue.offer(inputs, ChannelInput.Message({ message: toChannelMessage(message) }));

          return message;
        });

        const command = Effect.fn("WebChat.command")(function* (
          agentId: AgentId,
          name: ChannelCommandName,
        ) {
          yield* open(agentId);

          const answer = yield* Deferred.make<string>();

          yield* Queue.offer(
            inputs,
            ChannelInput.Command({
              channel: WEB_CHANNEL,
              conversation: placeOf(agentId),
              place: ConversationPlace.Direct(),
              command: name,
              respond: (text) => Effect.andThen(Deferred.succeed(answer, text), Effect.void),
            }),
          );

          return yield* Deferred.await(answer);
        });

        const messages = Effect.fn("WebChat.messages")(function* (
          agentId: AgentId,
          seq: number,
          limit: number,
        ) {
          yield* caw.agent(agentId);

          return yield* store.after(agentId, seq, limit);
        });

        const events = (agentId: AgentId) =>
          Stream.fromPubSub(feed).pipe(
            Stream.filter((item) => item.agentId === agentId),
            Stream.map((item) => item.event),
          );

        return { channel, post, command, messages, open, events };
      }),
    );
}
