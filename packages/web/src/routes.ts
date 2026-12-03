import { PageId } from "@caw/plugin-web/page";
import { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { Route } from "effect/ui";

export const AppRoute = Route.union({
  Home: Route.make("/"),
  Pages: Route.make("/pages"),
  Page: Route.make("/pages/:pageId", { params: { pageId: PageId } }),
  Agent: Route.make("/agents/:agentId", { params: { agentId: AgentId } }),
  NotFound: Route.make("/*"),
});

export type AppRoute = typeof AppRoute.Type;
