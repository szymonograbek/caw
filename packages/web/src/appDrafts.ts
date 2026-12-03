import { DraftKey, PageId } from "@caw/plugin-web/page";
import { Option } from "effect";
import { Command } from "effect/ui";
import { StartDraft } from "./appCommands.ts";
import { AppMessage, type CreatedDraft } from "./appModel.ts";
import { OpenedPage } from "./features/pages/domain/editorPage.ts";
import { AppRoute } from "./routes.ts";

/**
 * What the route's page is mounted under. A new path mounts a fresh page; a draft is keyed by
 * its whole address, since its parent is in the search. The Page a draft became keeps the
 * draft's key.
 */
export const pageKey = (route: AppRoute, maybeCreated: Option.Option<CreatedDraft>): string =>
  AppRoute.match(route, {
    Home: () => AppRoute.printPath(route),
    Pages: () => AppRoute.printPath(route),
    NewPage: () => AppRoute.print(route),
    Page: ({ params }) =>
      Option.match(
        Option.filter(maybeCreated, (created) => created.pageId === params.pageId),
        { onNone: () => AppRoute.printPath(route), onSome: (created) => created.key },
      ),
    Agent: () => AppRoute.printPath(route),
    NotFound: () => AppRoute.printPath(route),
  });

/** A draft's address without its key yet, as links write it: the app makes one up. */
export const isUnkeyedDraft = (route: AppRoute): boolean =>
  AppRoute.guards.NewPage(route) && route.search.draft === undefined;

export const startDraft = StartDraft.make().pipe(
  Command.map((draftKey) => AppMessage.StartedDraft({ draftKey })),
);

/**
 * How the editor opens the draft at `draftKey`: as one the person just started here, or as an
 * address opened again, whose draft may have become a Page since.
 */
export const openedDraft = (
  draftKey: DraftKey,
  maybeParentId: Option.Option<PageId>,
  maybeStarted: Option.Option<DraftKey>,
): OpenedPage =>
  Option.contains(maybeStarted, draftKey)
    ? OpenedPage.New({ draftKey, maybeParentId })
    : OpenedPage.Reopened({ draftKey, maybeParentId });
