import * as Fs from "node:fs/promises";
import * as NodePath from "node:path";
import { describe, expect, it } from "@effect/vitest";
import { AgentId, PluginName } from "@gloaming/caw-plugin-sdk/ids";
import { Caw } from "@gloaming/caw-plugin-sdk/plugin";
import { Context, Effect, Layer, Option } from "effect";
import { CawHome } from "../home/caw-home.ts";
import { temporaryHome, testCoreLayer } from "../testing/test-daemon.ts";
import { PluginScopes } from "./plugin-scopes.ts";

const daemon = Layer.unwrap(Effect.map(temporaryHome, (home) => testCoreLayer(home)));

/** `Caw` as the Plugin `probe` gets it. */
const pluginCaw = PluginScopes.use((scopes) =>
  Effect.succeed(Context.get(scopes.servicesFor(PluginName.make("probe")), Caw)),
);

describe("PluginScopes", () => {
  it.effect("reads and replaces an Agent's purpose, its Workspace's CLAUDE.md", () =>
    Effect.gen(function* () {
      const caw = yield* pluginCaw;
      const home = yield* CawHome;

      const agent = yield* caw.createAgent({
        name: "Research",
        purpose: Option.none(),
        description: Option.none(),
      });

      expect(yield* caw.purpose(agent.id)).toEqual(Option.none());

      yield* caw.setPurpose(agent.id, "Find papers.");

      expect(yield* caw.purpose(agent.id)).toEqual(Option.some("Find papers.\n"));
      expect(
        yield* Effect.promise(() =>
          Fs.readFile(NodePath.join(home.workspace(agent.id), "CLAUDE.md"), "utf8"),
        ),
      ).toBe("Find papers.\n");
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );

  it.effect("fails with AgentNotFound for an Agent that does not exist", () =>
    Effect.gen(function* () {
      const caw = yield* pluginCaw;
      const missing = AgentId.make("00000000-0000-4000-8000-000000000000");

      const read = yield* Effect.flip(caw.purpose(missing));
      const write = yield* Effect.flip(caw.setPurpose(missing, "Anything."));

      expect(read._tag).toBe("AgentNotFound");
      expect(write._tag).toBe("AgentNotFound");
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );
});
