import { Schema } from "effect";
import { defineTaggedUnion } from "foldkit/schema";
import { AgentSummary } from "./features/agents/domain/agent.ts";
import * as Chat from "./features/chat/model.ts";
import * as NewAgent from "./features/new-agent/model.ts";
import { AppRoute } from "./route.ts";
import { ApiProblem } from "./runtime/api-problem.ts";

/** The Agents the sidebar lists, oldest first as Caw returns them. */
export const AgentList = defineTaggedUnion({
  Loading: {},
  Failed: { problem: ApiProblem },
  Loaded: { agents: Schema.Array(AgentSummary) },
});

export type AgentList = typeof AgentList.Type;

/** Whether the sidebar shows on a narrow screen; on a wide one it always shows. */
const Sidebar = Schema.Literals(["Collapsed", "Expanded"]);

export const Model = Schema.Struct({
  route: AppRoute,
  agentList: AgentList,
  sidebar: Sidebar,
  newAgent: NewAgent.Model,
  /** The open Agent's chat, present while the route is that Agent's. */
  maybeChat: Schema.Option(Chat.Model),
  /**
   * The chat that stays on screen while the next one is `Opening`, so switching
   * Agents changes the page once instead of blanking it for a moment.
   */
  maybeLeavingChat: Schema.Option(Chat.Model),
});

export type Model = typeof Model.Type;
