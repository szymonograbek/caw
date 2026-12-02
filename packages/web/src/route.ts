import { PageId } from "@caw/plugin-web/page";
import { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { pipe, Schema } from "effect";
import { Route } from "foldkit";
import { defineRouteUnion, literal, schemaSegment, slash } from "foldkit/route";
import { LocaleSchema, localeSegment } from "./i18n/locale-segment.ts";
import { sourceLocale, type Locale } from "./i18n/locales.ts";

export const AppRoute = defineRouteUnion({
  Home: { locale: LocaleSchema },
  Pages: { locale: LocaleSchema },
  Page: { locale: LocaleSchema, pageId: PageId },
  Agent: { locale: LocaleSchema, agentId: AgentId },
  NotFound: { path: Schema.String },
});

export type AppRoute = typeof AppRoute.Type;

export const homeRouter = pipe(localeSegment, slash(Route.root), Route.mapTo(AppRoute.Home));

export const pagesRouter = pipe(
  localeSegment,
  slash(literal("pages")),
  Route.mapTo(AppRoute.Pages),
);

export const pageRouter = pipe(
  localeSegment,
  slash(literal("pages")),
  slash(schemaSegment("pageId", PageId)),
  Route.mapTo(AppRoute.Page),
);

export const agentRouter = pipe(
  localeSegment,
  slash(literal("agents")),
  slash(schemaSegment("agentId", AgentId)),
  Route.mapTo(AppRoute.Agent),
);

export const urlToAppRoute = Route.parseUrlWithFallback(
  Route.oneOf(pageRouter, pagesRouter, agentRouter, homeRouter),
  AppRoute.NotFound,
);

/** The locale a route was reached in; a path no page matched shows in the source locale. */
export const routeLocale = (route: AppRoute): Locale =>
  AppRoute.match(route, {
    Home: ({ locale }) => locale,
    Pages: ({ locale }) => locale,
    Page: ({ locale }) => locale,
    Agent: ({ locale }) => locale,
    NotFound: () => sourceLocale,
  });
