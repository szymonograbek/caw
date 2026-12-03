import { describe, expect, it } from "@effect/vitest";
import { Effect, Option, Ref, Schema } from "effect";
import { HttpClientRequest } from "effect/http";
import { daemon, setupWebApi as setup } from "./testing/web-api-fixture.ts";
import { AgentSummary } from "./web-agent.ts";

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

  it.effect("serves a same-origin page without the token, and no other site", () =>
    Effect.gen(function* () {
      const { call } = yield* setup;

      const agents = HttpClientRequest.get("/agents");

      const sameOrigin = yield* call(
        agents.pipe(HttpClientRequest.setHeader("sec-fetch-site", "same-origin")),
        "",
      );

      const crossSite = yield* call(
        agents.pipe(HttpClientRequest.setHeader("sec-fetch-site", "cross-site")),
        "",
      );

      expect([sameOrigin.status, crossSite.status]).toEqual([200, 401]);
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );

  it.effect("refuses a request that names another host, even with the token", () =>
    Effect.gen(function* () {
      const { call } = yield* setup;

      const named = (host: string) =>
        Effect.map(
          call(HttpClientRequest.get("/agents").pipe(HttpClientRequest.setHeader("host", host))),
          (response) => response.status,
        );

      expect([
        yield* named("evil.example"),
        yield* named("caw.localhost:2290"),
        yield* named("LOCALHOST"),
      ]).toEqual([403, 200, 200]);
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
        { id: first.id, name: "First", handle: "first", description: Option.none() },
        { id: second.id, name: "Second", handle: "second", description: Option.none() },
      ]);
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );

  it.effect("lists each Agent's description, null when it has none", () =>
    Effect.gen(function* () {
      const { createAgent, call } = yield* setup;

      const planner = yield* createAgent("Planner", {
        description: "Plans trips and books hotels",
      });

      const helper = yield* createAgent("Helper");

      const listed = yield* Effect.flatMap(
        call(HttpClientRequest.get("/agents")),
        (response) => response.json,
      );

      expect(listed).toEqual([
        { id: helper.id, name: "Helper", handle: "helper", description: null },
        {
          id: planner.id,
          name: "Planner",
          handle: "planner",
          description: "Plans trips and books hotels",
        },
      ]);
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );

  it.effect("refuses a description that is not one trimmed line of at most 200 characters", () =>
    Effect.gen(function* () {
      const { call } = yield* setup;

      const create = (description: string) =>
        Effect.map(
          call(
            HttpClientRequest.post("/agents").pipe(
              HttpClientRequest.bodyJsonUnsafe({ name: "Planner", description }),
            ),
          ),
          (response) => response.status,
        );

      expect(yield* create("Plans trips\nand books hotels")).toBe(400);
      expect(yield* create(" Plans trips")).toBe(400);
      expect(yield* create("")).toBe(400);
      expect(yield* create("x".repeat(201))).toBe(400);
      expect(yield* create("x".repeat(200))).toBe(201);
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );

  it.effect("answers 404 for an unknown Agent", () =>
    Effect.gen(function* () {
      const { post } = yield* setup;

      expect((yield* post("missing", "hello")).status).toBe(404);
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );
});
