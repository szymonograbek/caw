import { assert, describe, it } from "@effect/vitest";
import { Effect, Option } from "effect";
import { Story } from "effect/ui/testing";
import { agent } from "../../../testing/fixtures.ts";
import { agentValue, newAgentValue } from "../domain/agentMenu.ts";
import { AgentMenuEvents, AgentMenuMessage, AgentMenuNoDeps, AgentMenuState } from "./AgentMenu.ts";

const caw = agent("7d0c4b6e-1f2a-4c3d-8e9f-0a1b2c3d4e5f", "Caw");
const atlas = agent("0b6f1d0e-6a4f-4c8e-9a51-6f0e2c1b7d3a", "Atlas");

const agentMenu = () =>
  Story.make(AgentMenuNoDeps, { locale: "en", maybeOpenAgentId: Option.none() }).pipe(
    Effect.map((s) =>
      s.loaded("agents", [caw, atlas]).loaded("mainAgent", caw).loaded("pages", []),
    ),
  );

describe("the agent menu", () => {
  it.effect("opens and closes when the menu asks", () =>
    Effect.gen(function* () {
      const s = yield* agentMenu();

      s.send(AgentMenuMessage.RequestedOpenAgentMenu()).expectNone();
      assert.deepStrictEqual(s.model.menu, AgentMenuState.Open());

      s.send(AgentMenuMessage.RequestedCloseAgentMenu()).expectNone();
      assert.deepStrictEqual(s.model.menu, AgentMenuState.Closed());
    }),
  );

  it.effect("picking an Agent closes the menu and asks for that Agent's chat", () =>
    Effect.gen(function* () {
      const s = yield* agentMenu();

      s.send(AgentMenuMessage.RequestedOpenAgentMenu())
        .send(AgentMenuMessage.PickedAgentMenu({ value: agentValue(atlas.id) }))
        .emitted(AgentMenuEvents.ChoseAgent({ agentId: atlas.id }));
      assert.deepStrictEqual(s.model.menu, AgentMenuState.Closed());
    }),
  );

  it.effect("picking New agent closes the menu and asks for the New agent dialog", () =>
    Effect.gen(function* () {
      const s = yield* agentMenu();

      s.send(AgentMenuMessage.RequestedOpenAgentMenu())
        .send(AgentMenuMessage.PickedAgentMenu({ value: newAgentValue }))
        .emitted(AgentMenuEvents.ChoseNewAgent());
      assert.deepStrictEqual(s.model.menu, AgentMenuState.Closed());
    }),
  );

  it.effect("an Agent that left the list while the menu was open is not chosen", () =>
    Effect.gen(function* () {
      const s = yield* agentMenu();

      s.send(AgentMenuMessage.RequestedOpenAgentMenu())
        .loaded("agents", [caw])
        .send(AgentMenuMessage.PickedAgentMenu({ value: agentValue(atlas.id) }))
        .expectNone();
      assert.deepStrictEqual(s.current.emitted, []);
      assert.deepStrictEqual(s.model.menu, AgentMenuState.Closed());
    }),
  );

  it.effect("its retry asks the app to load the Agents again", () =>
    Effect.gen(function* () {
      const s = yield* agentMenu();

      s.send(AgentMenuMessage.ClickedRetryAgents()).emitted(AgentMenuEvents.RequestedRetry());
    }),
  );
});
