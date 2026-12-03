import { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { Option } from "effect";
import { describe, expect, test } from "vitest";
import { agentCrowGround } from "./agent-crow.ts";

const agentsNamed = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    id: AgentId.make(`agent-${index}`),
    name: `Agent ${index}`,
    handle: `agent-${index}`,
    description: Option.none(),
  }));

describe("an Agent's crow", () => {
  test("the first six Agents each stand on their own ground, the first on the brand's crimson", () => {
    const agents = agentsNamed(6);
    const grounds = agents.map((agent) => agentCrowGround(agents, agent.id));

    expect(grounds[0]).toBe("Crimson");
    expect(new Set(grounds).size).toBe(6);
  });

  test("a new Agent leaves the older Agents' crows as they were", () => {
    const before = agentsNamed(3);
    const after = agentsNamed(4);

    expect(before.map((agent) => agentCrowGround(after, agent.id))).toEqual(
      before.map((agent) => agentCrowGround(before, agent.id)),
    );
  });

  test("an Agent the list does not hold yet stands on crimson", () => {
    expect(agentCrowGround(agentsNamed(2), AgentId.make("unknown"))).toBe("Crimson");
  });
});
