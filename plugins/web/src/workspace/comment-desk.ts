import type { Agent } from "@gloaming/caw-plugin-sdk/agent";
import type { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { Option } from "effect";
import type { StoredThread } from "./page-comments.ts";
import { CommentAuthor, ThreadWork } from "./page-comment.ts";
import { handleOf, newMentions } from "./page-mentions.ts";

/*
 * Who answers a comment thread, and the replies in flight, as pure
 * transitions. One Agent answers a thread at a time. A person's reply that
 * arrives meanwhile is owed: it is answered once the Turn ends. A thread with
 * no Agent replying has no entry.
 */

/** An Agent answering a thread in a Background Turn. */
export interface Replying {
  readonly agent: Agent;
  /** The person replied during the Turn; this Agent answers it next. */
  readonly owed: Option.Option<Agent>;
  /** The Main Agent handed the thread to this Agent during its Turn; it answers instead. */
  readonly handedTo: Option.Option<Agent>;
}

const replying = (agent: Agent): Replying => ({
  agent,
  owed: Option.none(),
  handedTo: Option.none(),
});

export const workOf = (entry: Option.Option<Replying>): ThreadWork =>
  Option.match(entry, {
    onNone: () => ThreadWork.cases.Idle.make({}),
    onSome: ({ agent }) =>
      ThreadWork.cases.Replying.make({ agentId: agent.id, agentName: agent.name }),
  });

type Step = [start: boolean, Option.Option<Replying>];

/** The person commented and `agent` should answer: now when nobody is replying, else after the Turn. */
export const asked = (entry: Option.Option<Replying>, agent: Agent): Step =>
  Option.match(entry, {
    onNone: (): Step => [true, Option.some(replying(agent))],
    onSome: (current): Step => [false, Option.some({ ...current, owed: Option.some(agent) })],
  });

/** The thread goes to `agent`: now when nobody is replying, else in place of the replying Agent's answer. */
export const handedOver = (entry: Option.Option<Replying>, agent: Agent): Step =>
  Option.match(entry, {
    onNone: (): Step => [true, Option.some(replying(agent))],
    onSome: (current): Step => [false, Option.some({ ...current, handedTo: Option.some(agent) })],
  });

/**
 * The Turn ended. Its answer is posted unless the thread was handed over.
 * The next Turn, if any, answers everything said since, so one owed reply
 * and a handover make one more Turn, by the Agent it was handed to.
 */
export interface Answered {
  /** Whether the Turn's answer is posted as its Agent's comment. */
  readonly post: boolean;
  /** The Turn that runs next. */
  readonly next: Option.Option<Replying>;
}

export const answered = (current: Replying): Answered => ({
  post: Option.isNone(current.handedTo),
  next: Option.map(
    Option.orElse(current.handedTo, () => current.owed),
    replying,
  ),
});

/**
 * Who answers the person's new comment `text` in `thread`: the first Agent
 * it mentions by handle; else the thread's Agent, the last Agent that wrote in
 * it; else the Page's Agent. None leaves it to the Main Agent.
 */
export const answererOf = ({
  text,
  thread,
  pageAgent,
  agents,
}: {
  readonly text: string;
  readonly thread: StoredThread;
  readonly pageAgent: Option.Option<AgentId>;
  readonly agents: ReadonlyArray<Agent>;
}): Option.Option<Agent> => {
  const byId = (id: AgentId) => Option.fromNullishOr(agents.find((agent) => agent.id === id));

  const mentioned = newMentions({ reviewed: "", added: text }).flatMap((handle) =>
    agents.filter((agent) => handleOf(agent.name) === handle),
  );

  const threadAgent = Option.fromNullishOr(
    thread.comments
      .flatMap(({ author }) => (CommentAuthor.guards.Agent(author) ? [author.agentId] : []))
      .at(-1),
  );

  return Option.fromNullishOr(mentioned[0]).pipe(
    Option.orElse(() => Option.flatMap(threadAgent, byId)),
    Option.orElse(() => Option.flatMap(pageAgent, byId)),
  );
};
