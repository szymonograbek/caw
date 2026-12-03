import { WebStreamEvent } from "@caw/plugin-web/web-message";
import type { WebMessage } from "@caw/plugin-web/web-message";
import { assert, describe, it } from "@effect/vitest";
import { Effect, Fiber, Option, Stream } from "effect";
import { TestClock } from "effect/testing";
import { ApiError } from "#domain/apiProblem";
import { Connection } from "../features/chat/domain/transcript.ts";
import type { Transcript } from "../features/chat/domain/transcript.ts";
import { ChatFeed } from "../services/CawApi.ts";
import { agentId, chatMessage } from "../testing/fixtures.ts";
import { followChat } from "./LiveChat.ts";

const seqs = (transcript: Transcript) => transcript.messages.map((message) => message.seq);

const lastOf = (transcripts: ReadonlyArray<Transcript>) =>
  Option.getOrThrow(Option.fromNullishOr(transcripts.at(-1)));

const chatApi = (options: {
  readonly history: ReadonlyArray<WebMessage>;
  readonly missed: ReadonlyArray<WebMessage>;
  readonly feed: Stream.Stream<ChatFeed, ApiError>;
  readonly posted?: Stream.Stream<WebMessage>;
  readonly asked: Array<number>;
}) => ({
  messages: (_: typeof agentId, after: number) =>
    Effect.sync(() => {
      options.asked.push(after);

      return after === 0 ? options.history : options.missed;
    }),
  feed: () => options.feed,
  posted: () => options.posted ?? Stream.never,
});

const received = (message: WebMessage) =>
  ChatFeed.Received({ event: WebStreamEvent.cases.Message.make({ message }) });

describe("following an Agent's chat", () => {
  it.effect("catching up asks only for what came after the newest message", () =>
    Effect.gen(function* () {
      const asked: Array<number> = [];

      const api = chatApi({
        history: [chatMessage(1, "person", "Hello")],
        missed: [chatMessage(3, "agent", "Third"), chatMessage(2, "person", "Second")],
        feed: Stream.make(ChatFeed.Opened(), received(chatMessage(3, "agent", "Third"))),
        asked,
      });

      const transcripts = yield* followChat(api, agentId).pipe(Stream.take(3), Stream.runCollect);

      assert.deepStrictEqual(asked, [0, 1]);
      assert.deepStrictEqual(transcripts.map(seqs), [[1], [1, 2, 3], [1, 2, 3]]);
      assert.deepStrictEqual(lastOf(transcripts).connection, Connection.Lost());
    }),
  );

  it.effect("a message posted from this app joins the transcript", () =>
    Effect.gen(function* () {
      const api = chatApi({
        history: [chatMessage(1, "person", "Hello")],
        missed: [],
        feed: Stream.concat(Stream.make(ChatFeed.Opened()), Stream.never),
        posted: Stream.make(chatMessage(2, "person", "Plan my week")),
        asked: [],
      });

      const transcripts = yield* followChat(api, agentId).pipe(Stream.take(3), Stream.runCollect);

      assert.deepStrictEqual(seqs(lastOf(transcripts)), [1, 2]);
      assert.deepStrictEqual(lastOf(transcripts).connection, Connection.Live());
    }),
  );

  it.effect("a history that does not load fails the chat with Caw's reason", () =>
    Effect.gen(function* () {
      const api = {
        ...chatApi({ history: [], missed: [], feed: Stream.never, asked: [] }),
        messages: () => Effect.fail(new ApiError({ problem: "NotFound", cause: 404 })),
      };

      const error = yield* followChat(api, agentId).pipe(Stream.runCollect, Effect.flip);

      assert.strictEqual(error.problem, "NotFound");
    }),
  );

  it.effect("a stream that drops connects again two seconds later", () =>
    Effect.gen(function* () {
      const opened: Array<number> = [];

      const api = {
        ...chatApi({ history: [], missed: [], feed: Stream.empty, asked: [] }),
        feed: () =>
          Stream.fromEffect(Effect.sync(() => opened.push(opened.length))).pipe(
            Stream.flatMap(() => Stream.fail(new ApiError({ problem: "Unavailable", cause: 0 }))),
          ),
      };

      const fiber = yield* followChat(api, agentId).pipe(Stream.runDrain, Effect.forkChild);

      yield* TestClock.adjust("1 second");
      assert.strictEqual(opened.length, 1);
      yield* TestClock.adjust("1 second");
      assert.strictEqual(opened.length, 2);
      yield* Fiber.interrupt(fiber);
    }),
  );
});
