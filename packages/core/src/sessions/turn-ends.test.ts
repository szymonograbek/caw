import { describe, expect, it } from "@effect/vitest";
import { ConversationPlace } from "@gloaming/caw-plugin-sdk/channel";
import { EventType } from "@gloaming/caw-plugin-sdk/event-log";
import { ChannelName, ExternalConversationId } from "@gloaming/caw-plugin-sdk/ids";
import { Effect, Layer, Option, Ref } from "effect";
import { EventLog } from "../events/event-log.ts";
import { Conversations } from "../store/conversations.ts";
import { makeFakeChannel } from "../testing/fake-channel.ts";
import { makeFakeHarness } from "../testing/fake-harness.ts";
import {
  eventually,
  message,
  startPlugins,
  temporaryHome,
  testCoreLayer,
} from "../testing/test-daemon.ts";
import { BackgroundTurns } from "./background-turns.ts";

const daemon = Layer.unwrap(Effect.map(temporaryHome, (home) => testCoreLayer(home)));

const turnsEnded = EventLog.use((log) =>
  log.newest({ type: Option.some(EventType.make("core.turn_ended")), limit: 10 }),
);

describe("core.turn_ended", () => {
  it.effect("is logged for a Conversation's Turn and for a Background Turn", () =>
    Effect.gen(function* () {
      const channel = yield* makeFakeChannel;
      const harness = yield* makeFakeHarness;

      yield* startPlugins(channel, harness);
      yield* channel.say(message("dm", "m1", "hello", ConversationPlace.Direct()));
      yield* eventually(Effect.map(turnsEnded, (events) => events.length === 1));

      const conversation = yield* Conversations.use((conversations) =>
        conversations.find(ChannelName.make("fake"), ExternalConversationId.make("dm")),
      ).pipe(Effect.flatMap(Effect.fromOption));

      yield* BackgroundTurns.use((turns) => turns.run(conversation.agentId, "Tidy up"));

      const [chatSession, backgroundSession] = (yield* Ref.get(harness.sessions)).map(
        (session) => session.request.sessionId,
      );

      expect((yield* turnsEnded).map((event) => event.data).toReversed()).toEqual([
        {
          agentId: conversation.agentId,
          sessionId: chatSession,
          conversationId: conversation.id,
          outcome: "completed",
          background: false,
        },
        {
          agentId: conversation.agentId,
          sessionId: backgroundSession,
          conversationId: null,
          outcome: "completed",
          background: true,
        },
      ]);
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );
});
