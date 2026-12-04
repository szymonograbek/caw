import { describe, expect, it } from "@effect/vitest";
import { AgentId, PluginName } from "@gloaming/caw-plugin-sdk/ids";
import { Caw } from "@gloaming/caw-plugin-sdk/plugin";
import { Context, Effect, Layer, Option, Ref, Schema } from "effect";
import { AgentControl } from "../agents/agent-control.ts";
import { PluginScopes } from "../plugins/plugin-scopes.ts";
import { makeFakeChannel } from "../testing/fake-channel.ts";
import { makeFakeHarness } from "../testing/fake-harness.ts";
import { startPlugins, temporaryHome, testCoreLayer } from "../testing/test-daemon.ts";

const daemon = Layer.unwrap(Effect.map(temporaryHome, (home) => testCoreLayer(home)));

const Verdict = Schema.Struct({ matches: Schema.Boolean, reason: Schema.String });

/** A started fake Harness, an Agent, and `Caw` as a Plugin sees it. */
const setup = Effect.gen(function* () {
  const harness = yield* makeFakeHarness;
  const channel = yield* makeFakeChannel;

  yield* startPlugins(channel, harness);

  const agent = yield* AgentControl.use((control) =>
    control.create({
      name: "Mail",
      purpose: Option.none(),
      description: Option.none(),
      profile: Option.none(),
    }),
  );

  const caw = yield* PluginScopes.use((scopes) =>
    Effect.succeed(Context.get(scopes.servicesFor(PluginName.make("triggers")), Caw)),
  );

  return { harness, agent, caw };
});

describe("Caw.answer", () => {
  it.effect("asks the Agent's Harness for JSON of the schema and decodes it", () =>
    Effect.gen(function* () {
      const { harness, agent, caw } = yield* setup;

      yield* Ref.set(harness.nextAnswer, { matches: true, reason: "It is about CI" });

      const verdict = yield* caw.answer({
        agentId: agent.id,
        prompt: "Is it about coding?",
        schema: Verdict,
      });

      const [request] = yield* Ref.get(harness.answerRequests);

      expect(verdict).toEqual({ matches: true, reason: "It is about CI" });
      expect(request?.prompt).toBe("Is it about coding?");
      expect(request?.profile.name).toBe("default");
      expect(request?.env).toMatchObject({ PROFILE: "default", FROM_ENV: "1" });
      expect(request?.schema).toMatchObject({
        type: "object",
        properties: { matches: { type: "boolean" }, reason: { type: "string" } },
        required: ["matches", "reason"],
      });
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );

  it.effect("fails with a HarnessError when the JSON does not decode", () =>
    Effect.gen(function* () {
      const { harness, agent, caw } = yield* setup;

      yield* Ref.set(harness.nextAnswer, { matches: "yes" });

      const error = yield* Effect.flip(
        caw.answer({ agentId: agent.id, prompt: "Is it about coding?", schema: Verdict }),
      );

      expect(error._tag).toBe("HarnessError");
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );

  it.effect("fails with AgentNotFound for an unknown Agent", () =>
    Effect.gen(function* () {
      const { caw } = yield* setup;

      const error = yield* Effect.flip(
        caw.answer({ agentId: AgentId.make("ghost"), prompt: "Hi?", schema: Verdict }),
      );

      expect(error._tag).toBe("AgentNotFound");
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );
});
