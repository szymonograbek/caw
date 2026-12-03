import type { PageEntry } from "@caw/plugin-web/page";
import { PageWork } from "@caw/plugin-web/page";
import type { AgentSummary } from "@caw/plugin-web/web-agent";
import type { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { Array, Option } from "effect";
import type { CrowGround } from "../../ui/crow.ts";
import { agentCrowGround } from "./agent-crow.ts";

/** One co-worker in the crew bar: the Agent, its crow's ground, and the Page it works on now. */
export type CrewMember = Readonly<{
  agent: AgentSummary;
  ground: CrowGround;
  maybeWorkingOn: Option.Option<string>;
}>;

/** Whom a Page's work belongs to: the named Agent, or the Main Agent while it reads new text. */
const workerOf = (work: PageWork, maybeMainId: Option.Option<AgentId>) =>
  PageWork.match(work, {
    Idle: () => Option.none<AgentId>(),
    Reading: () => maybeMainId,
    Working: ({ agentId }) => Option.some(agentId),
  });

/**
 * The crew in the order people meet them: the Main Agent first, then the
 * others oldest first, each with the title of a Page it is working on.
 */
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
