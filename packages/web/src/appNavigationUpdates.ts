import { Option } from "effect";
import { Command, Router } from "effect/ui";
import { ShowCreatedPage } from "./appCommands.ts";
import { suggestionOn, takesSheet } from "./appChatSheet.ts";
import { AppDef } from "./appDef.ts";
import { isUnkeyedDraft, pageKey, startDraft } from "./appDrafts.ts";
import { ChatSheetState } from "./appModel.ts";
import { AppRoute } from "./routes.ts";

/** How the App follows the address: a new route, a draft getting its key, a draft becoming a Page. */
export const navigationUpdates = {
  ChangedRoute: AppDef.update("ChangedRoute", ($, { route }) => {
    const next = $.evolve({
      route: () => route,
      chatSheet: (chatSheet) => (takesSheet(route) ? chatSheet : ChatSheetState.Closed()),
      maybeSuggestion: (maybe) => Option.filter(maybe, (shown) => suggestionOn(route, shown)),
      maybeCreatedDraft: (maybe) =>
        Option.filter(
          maybe,
          (created) => AppRoute.guards.Page(route) && route.params.pageId === created.pageId,
        ),
      maybeStartedDraft: (maybe) =>
        Option.filter(
          maybe,
          (started) => AppRoute.guards.NewPage(route) && route.search.draft === started,
        ),
    });

    return isUnkeyedDraft(route) ? next.run(startDraft) : next;
  }),
  // The key goes into the address in place of the one without it, so Back skips that.
  StartedDraft: AppDef.update("StartedDraft", ($, { draftKey }) => {
    const route = $.model.route;

    if (!AppRoute.guards.NewPage(route) || route.search.draft !== undefined) {
      return $.model;
    }

    return $.evolve({ maybeStartedDraft: () => Option.some(draftKey) }).run(
      Router.patchSearch(AppRoute, route, { draft: draftKey }).pipe(Command.asNoop),
    );
  }),
  CreatedPage: AppDef.update("CreatedPage", ($, { pageId, maybeLeaving }) =>
    $.evolve({
      maybeCreatedDraft: () =>
        Option.some({ pageId, key: pageKey($.model.route, $.model.maybeCreatedDraft) }),
    }).run(ShowCreatedPage.make({ pageId, maybeLeaving })),
  ),
};
