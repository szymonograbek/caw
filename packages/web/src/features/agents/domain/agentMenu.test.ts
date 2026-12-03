import { AgentSummary } from "@caw/plugin-web/web-agent";
import { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { assert, describe, it } from "@effect/vitest";
import { Option, Schema } from "effect";
import { agent } from "../../../testing/fixtures.ts";
import { AgentMenuChoice, agentValue, choiceOf, newAgentValue } from "./agentMenu.ts";
import { crewOf } from "./crew.ts";

describe("the agent menu's choices", () => {
  it.prop(
    "every Agent on the menu is chosen by its own row",
    { agents: Schema.Array(AgentSummary) },
    ({ agents }) => {
      const crew = crewOf(agents, Option.none(), []);

      for (const member of crew) {
        assert.deepStrictEqual(
          choiceOf(agentValue(member.agent.id), crew),
          Option.some(AgentMenuChoice.Agent({ agentId: member.agent.id })),
        );
      }
    },
  );

  it("an Agent whose id reads like an action is still that Agent", () => {
    const lookalike = agent(newAgentValue, "Lookalike");
    const crew = crewOf([lookalike], Option.none(), []);

    assert.deepStrictEqual(
      choiceOf(agentValue(lookalike.id), crew),
      Option.some(AgentMenuChoice.Agent({ agentId: lookalike.id })),
    );
    assert.deepStrictEqual(choiceOf(newAgentValue, crew), Option.some(AgentMenuChoice.NewAgent()));
  });

  it("a row for an Agent no longer on the menu chooses nothing", () => {
    assert.deepStrictEqual(choiceOf(agentValue(AgentId.make("gone")), []), Option.none());
  });
});
