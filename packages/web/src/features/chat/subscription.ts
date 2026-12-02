import type { WebStreamEvent } from "@caw/plugin-web/web-message";
import { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { Effect, Match, Option, Schedule, Schema, Stream } from "effect";
import { Subscription } from "foldkit";
import { CawApi, ChatFeed } from "../../runtime/caw-api.ts";
import { Message } from "./message.ts";
import type { Model } from "./model.ts";
import { Page } from "./model.ts";

/** How long to wait before reconnecting a dropped stream. */
const reconnectDelay = "2 seconds";

const messageOf = (event: WebStreamEvent): Message =>
  Match.value(event).pipe(
    Match.tagsExhaustive({
      Message: ({ message }) => Message.ReceivedMessage({ message }),
      Typing: ({ active }) => (active ? Message.StartedTyping() : Message.StoppedTyping()),
      ToolCall: ({ id, name }) => Message.ReceivedToolCall({ id, name }),
    }),
  );

/**
 * One connection: `ConnectedStream` once it opens, then a Message per event,
 * and `LostStream` when it fails or the daemon closes it.
 */
const connectOnce = (api: CawApi["Service"], agentId: AgentId) =>
  api.feed(agentId).pipe(
    Stream.map((feed) =>
      ChatFeed.$match(feed, {
        Opened: () => Message.ConnectedStream(),
        Received: ({ event }) => messageOf(event),
      }),
    ),
    Stream.concat(Stream.make(Message.LostStream())),
    Stream.catchTag("ApiError", () => Stream.make(Message.LostStream())),
  );

/** The open chat's live stream, reconnecting for as long as the chat stays open. */
export const subscriptions = Subscription.make<Model, Message, CawApi>()((entry) => ({
  stream: entry(
    { maybeAgentId: Schema.Option(AgentId) },
    {
      modelToDependencies: (model) => ({
        maybeAgentId: Page.match(model.page, {
          Opening: () => Option.none(),
          Loading: () => Option.none(),
          Failed: () => Option.none(),
          Open: () => Option.some(model.agentId),
        }),
      }),
      dependenciesToStream: ({ maybeAgentId }) =>
        Option.match(maybeAgentId, {
          onNone: () => Stream.empty,
          onSome: (agentId) =>
            Stream.unwrap(
              Effect.gen(function* () {
                const api = yield* CawApi;

                return connectOnce(api, agentId).pipe(
                  Stream.repeat(Schedule.spaced(reconnectDelay)),
                );
              }),
            ),
        }),
    },
  ),
}));
