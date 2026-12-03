import type { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { Array, Data, Option } from "effect";
import type { AgentWork, CrewMember } from "./crew.ts";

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

/** One crew member at work on a Page. */
export interface BusyMember {
  readonly member: CrewMember;
  readonly work: AgentWork;
}

/**
 * Who is at work, as the top bar shows it: the one Agent and its Page, or, once two or more
 * are busy, all of them at once. Showing all of them keeps the bar from switching to another
 * Agent when a second one starts.
 */
export type CrewWork = Data.TaggedEnum<{
  One: BusyMember;
  Several: { readonly busy: readonly [BusyMember, BusyMember, ...ReadonlyArray<BusyMember>] };
}>;

export const CrewWork = Data.taggedEnum<CrewWork>();

/** Who in the crew is at work on a Page, in crew order. */
export const crewWorkOf = (crew: ReadonlyArray<CrewMember>): Option.Option<CrewWork> => {
  const busy = crew.flatMap((member) =>
    Option.match(member.maybeWork, {
      onNone: () => [],
      onSome: (work) => [{ member, work }],
    }),
  );

  const [first, second, ...rest] = busy;

  if (first === undefined) {
    return Option.none();
  }

  if (second === undefined) {
    return Option.some(CrewWork.One(first));
  }

  return Option.some(CrewWork.Several({ busy: [first, second, ...rest] }));
};
