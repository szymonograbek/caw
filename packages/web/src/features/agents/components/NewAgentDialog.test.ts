import { AgentSummary } from "@caw/plugin-web/web-agent";
import { assert, describe, it } from "@effect/vitest";
import { Effect, Layer, Option, Schema } from "effect";
import { agent } from "../../../testing/fixtures.ts";
import { answeringCawApi } from "../../../testing/answeringCawApi.ts";
import { CreateAgent, NewAgentDialogMessage } from "./NewAgentDialog.ts";

const atlas = agent("0b6f1d0e-6a4f-4c8e-9a51-6f0e2c1b7d3a", "Atlas");

const encodeAgent = Schema.encodeSync(Schema.fromJsonString(AgentSummary));

const create = CreateAgent.make({
  agent: { name: "Atlas", purpose: Option.none(), description: Option.none() },
});

describe("CreateAgent", () => {
  it.effect("reports the Agent Caw created", () =>
    Effect.gen(function* () {
      assert.deepStrictEqual(
        yield* create.effect,
        NewAgentDialogMessage.SucceededCreateAgent({ agent: atlas }),
      );
    }).pipe(
      Effect.provide(
        CreateAgent.layer.pipe(Layer.provide(answeringCawApi(201, encodeAgent(atlas)))),
      ),
    ),
  );

  it.effect("reports why Caw did not create it", () =>
    Effect.gen(function* () {
      assert.deepStrictEqual(
        yield* create.effect,
        NewAgentDialogMessage.FailedCreateAgent({ problem: "Rejected" }),
      );
    }).pipe(Effect.provide(CreateAgent.layer.pipe(Layer.provide(answeringCawApi(409, ""))))),
  );
});
