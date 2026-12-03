import { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { assert, describe, it } from "@effect/vitest";
import { crowGrounds } from "#components/Crow";
import { agentCrowGround } from "./agentCrow.ts";

describe("an Agent's crow", () => {
  it("keeps the ground it has today, so no release recolours an Agent the person knows", () => {
    const grounds = [
      "7d0c4b6e-1f2a-4c3d-8e9f-0a1b2c3d4e5f",
      "agent-shopping",
      "agent-0",
      "agent-1",
      "agent-2",
      "agent-5",
    ].map((id) => agentCrowGround(AgentId.make(id)));

    assert.deepStrictEqual(grounds, ["Ochre", "Teal", "Cobalt", "Plum", "Pine", "Crimson"]);
  });

  it("spreads Agents over every ground", () => {
    const grounds = new Set(
      Array.from({ length: 24 }, (_, index) => agentCrowGround(AgentId.make(`agent-${index}`))),
    );

    assert.strictEqual(grounds.size, crowGrounds.length);
  });

  it.prop(
    "an id names the same ground every time, however it was built",
    { id: AgentId },
    ({ id }) => {
      const rebuilt = AgentId.make(`${id.slice(0, 1)}${id.slice(1)}`);

      assert.strictEqual(agentCrowGround(rebuilt), agentCrowGround(id));
    },
  );
});
