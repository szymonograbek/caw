import type { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { Array, Option } from "effect";
import type { CrowGround } from "#components/Crow";
import { crowGrounds } from "#components/Crow";
import type { AgentSummary } from "@caw/plugin-web/web-agent";

export const agentCrowGround = (
  agents: ReadonlyArray<AgentSummary>,
  agentId: AgentId,
): CrowGround =>
  Array.findFirstIndex(agents, (agent) => agent.id === agentId).pipe(
    Option.flatMap((index) => Array.get(crowGrounds, index % crowGrounds.length)),
    Option.getOrElse((): CrowGround => "Crimson"),
  );
