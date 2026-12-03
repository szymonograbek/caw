import type { PageEntry } from "@caw/plugin-web/page";
import type { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { Array, Data, Option } from "effect";
import type { CrewMember } from "./crew.ts";

export type AgentMenuChoice = Data.TaggedEnum<{
  Agent: { readonly agentId: AgentId };
  NewAgent: {};
}>;

export const AgentMenuChoice = Data.taggedEnum<AgentMenuChoice>();

/** The menu's item values: each Agent's is prefixed, so no id can collide with an action's. */
const agentPrefix = "agent:";

export const newAgentValue = "new-agent";

export const agentValue = (agentId: AgentId): string => `${agentPrefix}${agentId}`;

/** What a picked menu value stands for, if it is still on the menu. */
export const choiceOf = (
  value: string,
  crew: ReadonlyArray<CrewMember>,
): Option.Option<AgentMenuChoice> => {
  if (value === newAgentValue) {
    return Option.some(AgentMenuChoice.NewAgent());
  }

  return Array.findFirst(crew, (member) => agentValue(member.agent.id) === value).pipe(
    Option.map((member) => AgentMenuChoice.Agent({ agentId: member.agent.id })),
  );
};

/** The Agent the menu's button shows: the one whose chat is open, else the Main Agent, which leads the crew. */
export const shownMemberOf = (
  crew: ReadonlyArray<CrewMember>,
  maybeOpenAgentId: Option.Option<AgentId>,
): Option.Option<CrewMember> =>
  Option.flatMap(maybeOpenAgentId, (agentId) =>
    Array.findFirst(crew, (member) => member.agent.id === agentId),
  ).pipe(Option.orElse(() => Array.head(crew)));

export interface CrewWork {
  readonly member: CrewMember;
  readonly page: PageEntry;
  /** How many other Agents are working on a Page too. */
  readonly others: number;
}

/** The first Agent at work on a Page, in crew order, and how many more are. */
export const crewWorkOf = (crew: ReadonlyArray<CrewMember>): Option.Option<CrewWork> => {
  const working = crew.flatMap((member) =>
    Option.match(member.maybeWorkingOn, {
      onNone: () => [],
      onSome: (page) => [{ member, page }],
    }),
  );

  return Array.head(working).pipe(
    Option.map(({ member, page }) => ({ member, page, others: working.length - 1 })),
  );
};
