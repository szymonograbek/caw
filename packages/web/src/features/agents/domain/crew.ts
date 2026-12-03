import type { PageEntry } from "@caw/plugin-web/page";
import { PageWork } from "@caw/plugin-web/page";
import type { AgentSummary } from "@caw/plugin-web/web-agent";
import type { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { Array, Option } from "effect";
import type { CrowGround } from "#components/Crow";
import { agentCrowGround } from "./agentCrow.ts";

export type CrewMember = Readonly<{
  agent: AgentSummary;
  ground: CrowGround;
  maybeWorkingOn: Option.Option<string>;
}>;

const workerOf = (work: PageWork, maybeMainId: Option.Option<AgentId>) =>
  PageWork.match(work, {
    Idle: () => Option.none<AgentId>(),
    Reading: () => maybeMainId,
    Working: ({ agentId }) => Option.some(agentId),
  });

export const crewOf = (
  agents: ReadonlyArray<AgentSummary>,
  maybeMain: Option.Option<AgentSummary>,
  entries: ReadonlyArray<PageEntry>,
): ReadonlyArray<CrewMember> => {
  const maybeMainId = Option.map(maybeMain, (main) => main.id);
  const others = agents.filter((agent) => !Option.contains(maybeMainId, agent.id));

  return [...Option.toArray(maybeMain), ...others].map((agent) => ({
    agent,
    ground: agentCrowGround(agents, agent.id),
    maybeWorkingOn: Array.findFirst(entries, (entry) =>
      Option.contains(workerOf(entry.work, maybeMainId), agent.id),
    ).pipe(Option.map((entry) => entry.title)),
  }));
};
