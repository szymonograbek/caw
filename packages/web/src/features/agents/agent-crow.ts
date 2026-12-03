import type { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { Array, Option } from "effect";
import type { CrowGround } from "../../ui/crow.ts";
import { crowGrounds } from "../../ui/crow.ts";
import type { AgentSummary } from "@caw/plugin-web/web-agent";

/**
 * The ground of an Agent's crow: the grounds in turn, in the order the Agents
 * were made (Caw lists them oldest first), so the first six never share one
 * and a new Agent never changes an older one's crow.
 */
export const agentCrowGround = (
  agents: ReadonlyArray<AgentSummary>,
  agentId: AgentId,
): CrowGround =>
  Array.findFirstIndex(agents, (agent) => agent.id === agentId).pipe(
    Option.flatMap((index) => Array.get(crowGrounds, index % crowGrounds.length)),
    Option.getOrElse((): CrowGround => "Crimson"),
  );
