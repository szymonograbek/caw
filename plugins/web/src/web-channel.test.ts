import { describe, expect, it } from "@effect/vitest";
import { fromDefinition } from "@caw/core/loaded-plugin";
import { makeFakeHarness } from "@caw/core/testing/fake-harness";
import {
  eventually,
  runCliCommand,
  startHarnessWith,
  temporaryHome,
  testCoreLayer,
} from "@caw/core/testing/test-daemon";
import { Effect, Layer, Ref, Schema } from "effect";
import { FetchHttpClient, HttpClient, HttpClientRequest } from "effect/http";
import web from "./index.ts";

const daemon = Layer.unwrap(Effect.map(temporaryHome, (home) => testCoreLayer(home)));

const AgentSummary = Schema.Struct({ id: Schema.String, name: Schema.String });

const StoredMessage = Schema.Struct({
  seq: Schema.Int,
  role: Schema.String,
  text: Schema.String,
});

const Messages = Schema.Array(StoredMessage);

/** `caw web` prints `url <url>` and `token <token>` lines. */
const Connection = Schema.Struct({ url: Schema.String, token: Schema.String });

const connection = Effect.flatMap(runCliCommand("web"), (printed) =>
  Schema.decodeUnknownEffect(Connection)(
    Object.fromEntries(printed.split("\n").map((line) => line.split(/\s+/, 2))),
  ),
);

/** Starts core with the fake Harness and the web Plugin, and an HTTP client for its API. */
const setup = Effect.gen(function* () {
  const harness = yield* makeFakeHarness;

  yield* startHarnessWith(harness, [fromDefinition(web)]);

  const { url, token } = yield* connection;
  const http = yield* HttpClient.HttpClient;

  const call = (request: HttpClientRequest.HttpClientRequest, bearer = token) =>
    http.execute(
      request.pipe(HttpClientRequest.prependUrl(url), HttpClientRequest.bearerToken(bearer)),
    );

  const json = <A, I>(schema: Schema.Codec<A, I>, request: HttpClientRequest.HttpClientRequest) =>
    Effect.flatMap(call(request), (response) =>
      Effect.flatMap(response.json, Schema.decodeUnknownEffect(schema)),
    );

  const createAgent = (name: string) =>
    json(
      AgentSummary,
      HttpClientRequest.post("/agents").pipe(HttpClientRequest.bodyJsonUnsafe({ name })),
    );

  const post = (agentId: string, text: string) =>
    call(
      HttpClientRequest.post(`/agents/${agentId}/messages`).pipe(
        HttpClientRequest.bodyJsonUnsafe({ text }),
      ),
    );

  const messages = (agentId: string, after = 0) =>
    json(Messages, HttpClientRequest.get(`/agents/${agentId}/messages?after=${after}`));

  const messageCount = (agentId: string, count: number) =>
    eventually(Effect.map(messages(agentId), (all) => all.length >= count));

  return { harness, url, call, json, createAgent, post, messages, messageCount };
}).pipe(Effect.provide(FetchHttpClient.layer));

describe("web Channel", () => {
  it.effect("answers a posted message with the Harness's reply, readable after its seq", () =>
    Effect.gen(function* () {
      const { createAgent, post, messages, messageCount } = yield* setup;

      const agent = yield* createAgent("Helper");
      const posted = yield* post(agent.id, "hello");

      expect(posted.status).toBe(201);

      yield* messageCount(agent.id, 2);

      expect(yield* messages(agent.id, 1)).toEqual([
        expect.objectContaining({ seq: 2, role: "agent", text: "reply 1" }),
      ]);
      expect(yield* messages(agent.id)).toEqual([
        expect.objectContaining({ seq: 1, role: "person", text: "hello" }),
        expect.objectContaining({ seq: 2, role: "agent", text: "reply 1" }),
      ]);
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );

  it.effect("refuses requests without the bearer token", () =>
    Effect.gen(function* () {
      const { call } = yield* setup;

      const missing = yield* call(HttpClientRequest.get("/agents"), "");
      const wrong = yield* call(HttpClientRequest.get("/agents"), "not-the-token");
      const right = yield* call(HttpClientRequest.get("/agents"));

      expect([missing.status, wrong.status, right.status]).toEqual([401, 401, 200]);
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );

  it.effect("/new closes the Session and keeps the stored messages", () =>
    Effect.gen(function* () {
      const { harness, createAgent, post, messages, messageCount, json } = yield* setup;

      const agent = yield* createAgent("Helper");

      yield* post(agent.id, "hello");
      yield* messageCount(agent.id, 2);

      const answer = yield* json(
        Schema.Struct({ text: Schema.String }),
        HttpClientRequest.post(`/agents/${agent.id}/new`),
      );

      const closed = yield* Effect.flatMap(Ref.get(harness.sessions), (sessions) =>
        Effect.forEach(sessions, (session) => Ref.get(session.closed)),
      );

      expect(answer.text).toBe("Started a new session.");
      expect(closed).toEqual([true]);
      expect((yield* messages(agent.id)).map((message) => message.text)).toEqual([
        "hello",
        "reply 1",
      ]);

      yield* post(agent.id, "again");
      yield* messageCount(agent.id, 4);

      expect(yield* Ref.get(harness.sessions)).toHaveLength(2);
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );

  it.effect("keeps each Agent's messages apart", () =>
    Effect.gen(function* () {
      const { createAgent, post, messages, messageCount, json } = yield* setup;

      const first = yield* createAgent("First");
      const second = yield* createAgent("Second");

      yield* post(first.id, "to first");
      yield* post(second.id, "to second");
      yield* messageCount(first.id, 2);
      yield* messageCount(second.id, 2);

      const texts = (agentId: string) =>
        Effect.map(messages(agentId), (all) => all.map((message) => message.text));

      expect(yield* texts(first.id)).toEqual(["to first", "reply 1"]);
      expect(yield* texts(second.id)).toEqual(["to second", "reply 1"]);
      expect(yield* json(Schema.Array(AgentSummary), HttpClientRequest.get("/agents"))).toEqual([
        { id: first.id, name: "First" },
        { id: second.id, name: "Second" },
      ]);
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );

  it.effect("answers 404 for an unknown Agent", () =>
    Effect.gen(function* () {
      const { post } = yield* setup;

      expect((yield* post("missing", "hello")).status).toBe(404);
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );
});
