import { WebStreamEvent } from "@caw/plugin-web/web-message";
import { it } from "@effect/vitest";
import { Effect, Layer, Schema, Stream } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";
import { describe, expect } from "vitest";
import { agentId, chatMessage } from "../features/chat/chat-fixture.ts";
import { CawApi, ChatFeed } from "./caw-api.ts";

const encodeEvent = Schema.encodeSync(Schema.fromJsonString(WebStreamEvent));

const sse = (events: ReadonlyArray<WebStreamEvent>) =>
  events.map((event) => `event: ${event._tag}\ndata: ${encodeEvent(event)}\n\n`).join("");

/** Answers every request with `body` and `status`, and records the paths it was asked for. */
const fakeApi = (status: number, body: string, paths: Array<string>) =>
  CawApi.layerWithoutClient.pipe(
    Layer.provide(
      Layer.succeed(
        HttpClient.HttpClient,
        HttpClient.make((request, url) => {
          paths.push(`${url.pathname}${url.search}`);

          return Effect.succeed(
            HttpClientResponse.fromWeb(request, new Response(body, { status })),
          );
        }),
      ),
    ),
  );

describe("CawApi", () => {
  it.effect("reads an Agent's live stream as typed events after it opens", () => {
    const reply = chatMessage(2, "agent", "Done. 🐦");

    const events: ReadonlyArray<WebStreamEvent> = [
      WebStreamEvent.cases.Typing.make({ active: true }),
      WebStreamEvent.cases.ToolCall.make({ id: "call-1", name: "Read", input: { path: "a.md" } }),
      WebStreamEvent.cases.Message.make({ message: reply }),
    ];

    const paths: Array<string> = [];

    return Effect.gen(function* () {
      const api = yield* CawApi;
      const feed = yield* Stream.runCollect(api.feed(agentId));

      expect(feed).toEqual([
        ChatFeed.Opened(),
        ...events.map((event) => ChatFeed.Received({ event })),
      ]);
      expect(paths).toEqual([`/api/agents/${agentId}/stream`]);
    }).pipe(Effect.provide(fakeApi(200, sse(events), paths)));
  });

  it.effect("turns a missing Agent into a NotFound problem", () => {
    const paths: Array<string> = [];

    return Effect.gen(function* () {
      const api = yield* CawApi;
      const error = yield* Effect.flip(api.messages(agentId, 0));

      expect(error.problem).toBe("NotFound");
      expect(paths).toEqual([`/api/agents/${agentId}/messages?after=0&limit=200`]);
    }).pipe(Effect.provide(fakeApi(404, "Not Found", paths)));
  });

  it.effect("turns a body that is not the expected shape into an Unreadable problem", () => {
    return Effect.gen(function* () {
      const api = yield* CawApi;
      const error = yield* Effect.flip(api.agents);

      expect(error.problem).toBe("Unreadable");
    }).pipe(Effect.provide(fakeApi(200, '[{"id":1}]', [])));
  });
});
