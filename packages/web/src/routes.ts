import { DraftKey, PageId } from "@caw/plugin-web/page";
import { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { Schema } from "effect";
import { Route } from "effect/ui";

export const AppRoute = Route.union({
  Home: Route.make("/"),
  Pages: Route.make("/pages"),
  /**
   * A Page not created yet: a draft in the browser, under `parent` when it has one. Links
   * leave out `draft`; the app makes up the draft's key on arrival and writes it into the
   * address, so a reload finds the Page the draft became.
   */
  NewPage: Route.make("/pages/new", {
    search: { parent: Schema.optional(PageId), draft: Schema.optional(DraftKey) },
  }),
  Page: Route.make("/pages/:pageId", { params: { pageId: PageId } }),
  Agent: Route.make("/agents/:agentId", { params: { agentId: AgentId } }),
  NotFound: Route.make("/*"),
});

export type AppRoute = typeof AppRoute.Type;
