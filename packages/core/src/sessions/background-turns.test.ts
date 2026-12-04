import { describe, expect, it } from "@effect/vitest";
import { ConversationPlace } from "@gloaming/caw-plugin-sdk/channel";
import { SessionOwner } from "@gloaming/caw-plugin-sdk/conversation";
import { CawEvent } from "@gloaming/caw-plugin-sdk/events";
import { HarnessError, HarnessEvent } from "@gloaming/caw-plugin-sdk/harness";
import { AgentId, ChannelName, ExternalConversationId } from "@gloaming/caw-plugin-sdk/ids";
import { Effect, Fiber, Layer, Option, Queue, Ref, Stream } from "effect";
import { TestClock } from "effect/testing";
import { AgentControl } from "../agents/agent-control.ts";
import { EventBus } from "../events/event-bus.ts";
import { Conversations } from "../store/conversations.ts";
import { Sessions } from "../store/sessions.ts";
import { makeFakeChannel } from "../testing/fake-channel.ts";
import type { FakeSession } from "../testing/fake-harness.ts";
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

const setup = Effect.gen(function* () {
  const channel = yield* makeFakeChannel;
  const harness = yield* makeFakeHarness;

  yield* startPlugins(channel, harness);

  const agent = yield* AgentControl.use((control) =>
    control.create({
      name: "Research",
      purpose: Option.none(),
      description: Option.none(),
      profile: Option.none(),
    }),
  );

  /** The Session the fake Harness opened most recently, once there are `count`. */
  const latestSession = (count: number) =>
    Effect.gen(function* () {
      yield* eventually(Effect.map(Ref.get(harness.sessions), (all) => all.length >= count));

      const all = yield* Ref.get(harness.sessions);
      const latest = all[count - 1];

      return latest === undefined ? yield* Effect.die("no Session") : latest;
    });

  return { channel, harness, agent, latestSession };
});

const storedOwnerAndStatus = (session: FakeSession) =>
  Sessions.use((sessions) => sessions.get(session.request.sessionId)).pipe(
    Effect.map(Option.map(({ session: row }) => ({ owner: row.owner, status: row.status }))),
  );

/** Every Event published from now on, in order. */
const recordEvents = Effect.gen(function* () {
  const bus = yield* EventBus;
  const seen = yield* Ref.make<ReadonlyArray<CawEvent>>([]);

  yield* bus.events.pipe(
    Stream.runForEach((event) => Ref.update(seen, (all) => [...all, event])),
    Effect.forkChild({ startImmediately: true }),
  );

  return seen;
});

describe("BackgroundTurns", () => {
  it.effect("returns the Turn's text without posting it or touching a chat's Session", () =>
    Effect.gen(function* () {
      const { channel, latestSession } = yield* setup;
      const turns = yield* BackgroundTurns;

      yield* channel.say(message("dm", "m1", "hello", ConversationPlace.Direct()));
      yield* eventually(Effect.map(Ref.get(channel.sent), (sent) => sent.length === 1));

      const conversation = yield* Conversations.use((conversations) =>
        conversations.find(ChannelName.make("fake"), ExternalConversationId.make("dm")),
      ).pipe(Effect.flatMap(Effect.fromOption));

      const chatSession = yield* Sessions.use((sessions) => sessions.current(conversation.id));
      const events = yield* recordEvents;

      const reply = yield* turns.run(conversation.agentId, "List your pinned Memories");

      const background = yield* latestSession(2);

      expect(reply).toBe("reply 1");
      expect(yield* Ref.get(background.inputs)).toEqual(["List your pinned Memories"]);
      expect(yield* Ref.get(background.closed)).toBe(true);
      expect(yield* Ref.get(channel.sent)).toHaveLength(1);
      expect(yield* Sessions.use((sessions) => sessions.current(conversation.id))).toEqual(
        chatSession,
      );
      expect(background.request.owner).toEqual(
        SessionOwner.cases.Background.make({ agentId: conversation.agentId }),
      );
      expect(yield* storedOwnerAndStatus(background)).toEqual(
        Option.some({ owner: background.request.owner, status: "closed" }),
      );
      expect(background.request.env["CAW_AGENT_ID"]).toBe(conversation.agentId);
      expect(background.request.env["CAW_SESSION_ID"]).toBe(background.request.sessionId);
      expect(background.request.env).not.toHaveProperty("CAW_CONVERSATION_ID");
      expect(background.request.systemPrompt[0]).toContain("nothing you write is posted");

      yield* eventually(
        Effect.map(Ref.get(events), (seen) => seen.some(CawEvent.$is("SessionClosed"))),
      );

      expect((yield* Ref.get(events)).map((event) => event._tag)).toEqual([
        "SessionOpened",
        "BackgroundTurnStarted",
        "TurnStarted",
        "HarnessEventReceived",
        "HarnessEventReceived",
        "HarnessEventReceived",
        "TurnEnded",
        "SessionClosed",
      ]);
      expect((yield* Ref.get(events)).find(CawEvent.$is("BackgroundTurnStarted"))).toEqual(
        CawEvent.BackgroundTurnStarted({
          sessionId: background.request.sessionId,
          agentId: conversation.agentId,
          prompt: "List your pinned Memories",
        }),
      );
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );

  it.effect("joins the Turn's text blocks", () =>
    Effect.gen(function* () {
      const { harness, agent, latestSession } = yield* setup;
      const turns = yield* BackgroundTurns;

      yield* Ref.set(harness.manual, true);

      const running = yield* turns
        .run(agent.id, "Tidy up")
        .pipe(Effect.forkChild({ startImmediately: true }));

      const session = yield* latestSession(1);

      yield* Queue.offerAll(session.events, [
        HarnessEvent.Text({ text: "Merged two pages." }),
        HarnessEvent.ToolCall({ id: "t1", name: "memory_list", input: {} }),
        HarnessEvent.Text({ text: "Done." }),
        HarnessEvent.TurnEnded(),
      ]);

      expect(yield* Fiber.join(running)).toBe("Merged two pages.\n\nDone.");
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );

  it.effect("fails with the Harness's error and closes the Session", () =>
    Effect.gen(function* () {
      const { harness, agent, latestSession } = yield* setup;
      const turns = yield* BackgroundTurns;

      yield* Ref.set(harness.manual, true);

      const running = yield* turns
        .run(agent.id, "Tidy up")
        .pipe(Effect.flip, Effect.forkChild({ startImmediately: true }));

      const session = yield* latestSession(1);

      yield* Queue.offer(
        session.events,
        HarnessEvent.Failed({
          error: new HarnessError({ harness: "fake", message: "overloaded", cause: undefined }),
        }),
      );

      const error = yield* Fiber.join(running);

      expect(error._tag).toBe("HarnessError");
      expect(error.message).toBe("overloaded");
      expect(yield* storedOwnerAndStatus(session)).toEqual(
        Option.some({
          owner: SessionOwner.cases.Background.make({ agentId: agent.id }),
          status: "closed",
        }),
      );
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );

  it.effect("fails with a HarnessError when the Turn outlasts the timeout", () =>
    Effect.gen(function* () {
      const { harness, agent, latestSession } = yield* setup;
      const turns = yield* BackgroundTurns;

      yield* Ref.set(harness.manual, true);

      const running = yield* turns
        .run(agent.id, "Tidy up")
        .pipe(Effect.flip, Effect.forkChild({ startImmediately: true }));

      const session = yield* latestSession(1);

      yield* TestClock.adjust("9 minutes");
      expect(running.pollUnsafe()).toBeUndefined();

      yield* TestClock.adjust("1 minute");

      const error = yield* Fiber.join(running);

      expect(error._tag).toBe("HarnessError");
      expect(error.message).toBe("The Background Turn took longer than 10m.");
      expect(yield* Ref.get(session.closed)).toBe(true);
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );

  it.effect("fails with AgentNotFound for an unknown Agent", () =>
    Effect.gen(function* () {
      yield* setup;

      const error = yield* BackgroundTurns.use((turns) =>
        turns.run(AgentId.make("nobody"), "Tidy up"),
      ).pipe(Effect.flip);

      expect(error._tag).toBe("AgentNotFound");
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );
});
