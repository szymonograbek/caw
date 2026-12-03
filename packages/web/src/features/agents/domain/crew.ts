import type { PageEntry } from "@caw/plugin-web/page";
import { PageWork } from "@caw/plugin-web/page";
import type { AgentSummary } from "@caw/plugin-web/web-agent";
import type { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { Array, Data, Option } from "effect";
import type { CrowGround } from "#components/Crow";
import { agentCrowGround } from "./agentCrow.ts";

/** What an Agent is doing on a Page: the Main Agent reading it to hand it on, or an Agent working on it. */
export type AgentWork = Data.TaggedEnum<{
  Reading: { readonly page: PageEntry };
  Working: { readonly page: PageEntry };
}>;

export const AgentWork = Data.taggedEnum<AgentWork>();

export type CrewMember = Readonly<{
  agent: AgentSummary;
  ground: CrowGround;
  maybeWork: Option.Option<AgentWork>;
}>;

const workOn = (
  agentId: AgentId,
  page: PageEntry,
  maybeMainId: Option.Option<AgentId>,
): Option.Option<AgentWork> =>
  PageWork.match(page.work, {
    Idle: () => Option.none(),
    Reading: () =>
      Option.contains(maybeMainId, agentId)
        ? Option.some(AgentWork.Reading({ page }))
        : Option.none(),
    Working: (work) =>
      work.agentId === agentId ? Option.some(AgentWork.Working({ page })) : Option.none(),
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
    ground: agentCrowGround(agent.id),
    maybeWork: Array.findFirst(entries, (entry) => workOn(agent.id, entry, maybeMainId)),
  }));
};
