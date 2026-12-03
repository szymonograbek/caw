import { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { Option } from "effect";
import { ChatSheetState, type Suggestion } from "./appModel.ts";
import { AppRoute } from "./routes.ts";

/** Whether the route's page leaves room for a chat sheet; an Agent's page is a chat already. */
export const takesSheet = (route: AppRoute): boolean =>
  AppRoute.match(route, {
    Home: () => false,
    Pages: () => true,
    NewPage: () => true,
    Page: () => true,
    Agent: () => false,
    NotFound: () => true,
  });

export const sheetAgentOf = (chatSheet: ChatSheetState): Option.Option<AgentId> =>
  ChatSheetState.match(chatSheet, {
    Closed: () => Option.none(),
    Open: ({ agentId }) => Option.some(agentId),
  });

/** The agent whose chat is open, in the sheet or as the page. */
export const openAgentIdOf = (route: AppRoute, chatSheet: ChatSheetState): Option.Option<AgentId> =>
  AppRoute.match(route, {
    Home: () => sheetAgentOf(chatSheet),
    Pages: () => sheetAgentOf(chatSheet),
    NewPage: () => sheetAgentOf(chatSheet),
    Page: () => sheetAgentOf(chatSheet),
    Agent: ({ params }) => Option.some(params.agentId),
    NotFound: () => sheetAgentOf(chatSheet),
  });

export const toggledSheet = (chatSheet: ChatSheetState, agentId: AgentId): ChatSheetState =>
  Option.contains(sheetAgentOf(chatSheet), agentId)
    ? ChatSheetState.Closed()
    : ChatSheetState.Open({ agentId });

export const suggestionOn = (route: AppRoute, suggestion: Suggestion) =>
  AppRoute.guards.Agent(route) && route.params.agentId === suggestion.agentId;
