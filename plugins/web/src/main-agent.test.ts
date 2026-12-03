import * as Fs from "node:fs/promises";
import * as NodePath from "node:path";
import { describe, expect, it } from "@effect/vitest";
import { CawHome } from "@caw/core/caw-home";
import type { FakeHarness } from "@caw/core/testing/fake-harness";
import { eventually, restartPlugin } from "@caw/core/testing/test-daemon";
import { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { Effect, Ref } from "effect";
import { HttpClientRequest } from "effect/http";
import { mainAgentInstructions } from "./main-agent.ts";
import { shippedPurposes } from "./main-agent-shipped-purposes.ts";
import { daemon, setupWebApi } from "./testing/web-api-fixture.ts";
import { AgentSummary } from "./web-agent.ts";

const setup = Effect.gen(function* () {
  const api = yield* setupWebApi;
  const main = yield* api.json(AgentSummary, HttpClientRequest.get("/main"));
  const home = yield* CawHome;
  const claudeMd = NodePath.join(home.workspace(AgentId.make(main.id)), "CLAUDE.md");

  const readPurpose = Effect.promise(() => Fs.readFile(claudeMd, "utf8"));
  const writePurpose = (text: string) => Effect.promise(() => Fs.writeFile(claudeMd, text));

  return { ...api, main, readPurpose, writePurpose };
});

/** The system prompts of the Sessions the fake Harness opened for the Agent, once one has. */
const systemPromptOf = (harness: FakeHarness, agentId: string) => {
  const opened = Effect.map(Ref.get(harness.sessions), (all) =>
    all.filter((session) => session.request.agentId === agentId),
  );

  return Effect.andThen(
    eventually(Effect.map(opened, (sessions) => sessions.length > 0)),
    Effect.map(opened, (sessions) => sessions.flatMap((session) => session.request.systemPrompt)),
  );
};

const newPurpose = "# Caw\n\nYou are Caw, the person's main agent.\n";

describe("the Main Agent", () => {
  it.effect("gets its role in its own Sessions and in no other Agent's", () =>
    Effect.gen(function* () {
      const { harness, main, createAgent, post } = yield* setup;
      const other = yield* createAgent("Research");

      yield* post(main.id, "hello");
      yield* post(other.id, "hello");

      expect(yield* systemPromptOf(harness, main.id)).toContain(mainAgentInstructions);
      expect(yield* systemPromptOf(harness, other.id)).not.toContain(mainAgentInstructions);
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );

  it.effect("is created with a short purpose of its own, without the role", () =>
    Effect.gen(function* () {
      const { readPurpose } = yield* setup;

      expect(yield* readPurpose).toBe(newPurpose);
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );

  it.effect("has each purpose Caw used to write replaced when the web Plugin starts", () =>
    Effect.gen(function* () {
      const { readPurpose, writePurpose } = yield* setup;

      for (const shipped of shippedPurposes) {
        yield* writePurpose(shipped);
        yield* restartPlugin("web");

        expect(yield* readPurpose).toBe(newPurpose);
      }

      yield* restartPlugin("web");

      expect(yield* readPurpose).toBe(newPurpose);
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );

  it.effect("keeps a purpose the person edited", () =>
    Effect.gen(function* () {
      const { readPurpose, writePurpose } = yield* setup;
      const [first = ""] = shippedPurposes;
      const edited = `${first}\nAnswer in Polish.\n`;

      yield* writePurpose(edited);
      yield* restartPlugin("web");

      expect(yield* readPurpose).toBe(edited);
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );
});
