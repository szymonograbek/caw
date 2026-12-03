import { Option, Schema } from "effect";
import { defineTaggedUnion } from "foldkit/schema";
import { AgentSummary } from "@caw/plugin-web/web-agent";
import { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import * as Chat from "./features/chat/model.ts";
import * as Dashboard from "./features/dashboard/model.ts";
import * as NewAgent from "./features/new-agent/model.ts";
import * as Editor from "./features/pages/editor/model.ts";
import * as PageListFeature from "./features/pages/list/model.ts";
import * as NewPage from "./features/pages/new-page/model.ts";
import { AppRoute } from "./route.ts";
import { ApiProblem } from "./runtime/api-problem.ts";

/** The Agents in the crew bar, oldest first as Caw returns them. */
export const AgentList = defineTaggedUnion({
  Loading: {},
  Failed: { problem: ApiProblem },
  Loaded: { agents: Schema.Array(AgentSummary) },
});

export type AgentList = typeof AgentList.Type;

/** The Agent whose chat is on Home; Caw creates it the first time it is asked for. */
export const MainAgent = defineTaggedUnion({
  Loading: {},
  Failed: { problem: ApiProblem },
  Loaded: { agent: AgentSummary },
});

export type MainAgent = typeof MainAgent.Type;

/**
 * The workspace's live stream. After it was `Lost`, the next connection reads
 * everything again, since events sent meanwhile never arrived.
 */
export const WorkspaceFeed = defineTaggedUnion({
  Connecting: {},
  Live: {},
  Lost: {},
});

export type WorkspaceFeed = typeof WorkspaceFeed.Type;

/**
 * The chat with one Agent that opens over whatever page is on screen, beside
 * it on a wide screen, so the person can talk to a co-worker without leaving
 * a Page. An Agent's own page is a chat already, so it never has one.
 */
export const ChatSheet = defineTaggedUnion({
  Closed: {},
  Open: { agentId: AgentId },
});

export type ChatSheet = typeof ChatSheet.Type;

export const Model = Schema.Struct({
  route: AppRoute,
  agentList: AgentList,
  mainAgent: MainAgent,
  chatSheet: ChatSheet,
  workspaceFeed: WorkspaceFeed,
  dashboard: Dashboard.Model,
  pageList: PageListFeature.Model,
  newAgent: NewAgent.Model,
  newPage: NewPage.Model,
  /** The open chat: the route's Agent, or the Agent the chat sheet is open with. */
  maybeChat: Schema.Option(Chat.Model),
  /**
   * The chat that stays on screen while the next one is `Opening`, so switching
   * Agents changes the page once instead of blanking it for a moment.
   */
  maybeLeavingChat: Schema.Option(Chat.Model),
  /** The open Page, present while the route is that Page's. */
  maybePage: Schema.Option(Editor.Model),
});

export type Model = typeof Model.Type;

/** The Main Agent's summary, once Caw has answered. */
export const mainAgentOf = (model: Model): Option.Option<AgentSummary> =>
  MainAgent.match(model.mainAgent, {
    Loading: () => Option.none(),
    Failed: () => Option.none(),
    Loaded: ({ agent }) => Option.some(agent),
  });

/** Every Agent Caw listed, the Main Agent among them; none until the list loads. */
export const agentsOf = (model: Model): ReadonlyArray<AgentSummary> =>
  AgentList.match(model.agentList, {
    Loading: () => [],
    Failed: () => [],
    Loaded: ({ agents }) => agents,
  });

/** The Agent the chat sheet is open with. */
export const sheetAgentOf = (model: Model): Option.Option<AgentId> =>
  ChatSheet.match(model.chatSheet, {
    Closed: () => Option.none(),
    Open: ({ agentId }) => Option.some(agentId),
  });
