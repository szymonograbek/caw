import { ApiError } from "#domain/apiProblem";
import type { WebMessage, WebStreamEvent } from "@caw/plugin-web/web-message";
import { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { Data, Effect, Schedule, Stream } from "effect";
import { Query } from "effect/ui";
import {
  addMessages,
  connected,
  lastSeq,
  lost,
  openedTranscript,
  receive,
  Transcript,
} from "../features/chat/domain/transcript.ts";
import { CawApi, ChatFeed } from "../services/CawApi.ts";

type ChatApi = Pick<CawApi["Service"], "messages" | "feed" | "posted">;

type ChatStep = Data.TaggedEnum<{
  Opened: {};
  Received: { readonly event: WebStreamEvent };
  Lost: {};
  Posted: { readonly message: WebMessage };
}>;

const ChatStep = Data.taggedEnum<ChatStep>();

const reconnectDelay = "2 seconds";

const connectOnce = (api: ChatApi, agentId: AgentId): Stream.Stream<ChatStep> =>
  api.feed(agentId).pipe(
    Stream.map((feed) =>
      ChatFeed.$match(feed, {
        Opened: () => ChatStep.Opened(),
        Received: ({ event }) => ChatStep.Received({ event }),
      }),
    ),
    Stream.concat(Stream.make(ChatStep.Lost())),
    Stream.catchTag("ApiError", () => Stream.make(ChatStep.Lost())),
  );

const catchUp = (api: ChatApi, agentId: AgentId, transcript: Transcript) =>
  api.messages(agentId, lastSeq(transcript.messages)).pipe(
    Effect.map((missed) => addMessages(connected(transcript), missed)),
    Effect.catchTag("ApiError", () => Effect.succeed(connected(transcript))),
  );

const step = (
  api: ChatApi,
  agentId: AgentId,
  transcript: Transcript,
  next: ChatStep,
): Effect.Effect<Transcript> =>
  ChatStep.$match(next, {
    Opened: () => catchUp(api, agentId, transcript),
    Received: ({ event }) => Effect.succeed(receive(transcript, event)),
    Lost: () => Effect.succeed(lost(transcript)),
    Posted: ({ message }) => Effect.succeed(addMessages(transcript, [message])),
  });

export const followChat = (api: ChatApi, agentId: AgentId): Stream.Stream<Transcript, ApiError> =>
  Stream.unwrap(
    Effect.map(api.messages(agentId, 0), (history) => {
      const opened = openedTranscript(agentId, history);

      const steps = Stream.merge(
        connectOnce(api, agentId).pipe(Stream.repeat(Schedule.spaced(reconnectDelay))),
        Stream.map(api.posted(agentId), (message) => ChatStep.Posted({ message })),
      );

      return Stream.concat(
        Stream.make(opened),
        steps.pipe(
          Stream.mapAccumEffect(
            () => opened,
            (transcript, next) =>
              Effect.map(step(api, agentId, transcript, next), (changed) =>
                changed === transcript ? [transcript, []] : [changed, [changed]],
              ),
          ),
        ),
      );
    }),
  );

export class LiveChat extends Query.StreamService<LiveChat>()("chat/LiveChat", {
  args: { agentId: AgentId },
  success: Transcript,
  error: ApiError,
  idleTimeToLive: "5 seconds",
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* CawApi;

      return ({ agentId }) => followChat(api, agentId);
    }),
  );
}
