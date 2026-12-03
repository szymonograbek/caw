import { WorkspaceEvent } from "@caw/plugin-web/page";
import { Effect } from "effect";
import { Command, Query, UiSchema } from "effect/ui";
import { GetDashboard } from "./GetDashboard.ts";
import { GetPage } from "./GetPage.ts";
import { ListAgents } from "./ListAgents.ts";
import { ListCommentThreads } from "./ListCommentThreads.ts";
import { ListPages } from "./ListPages.ts";

export const WorkspaceChange = UiSchema.TaggedEnum({
  Announced: { event: WorkspaceEvent },
  Reconnected: {},
});

export type WorkspaceChange = typeof WorkspaceChange.Type;

const announcedStale = (event: WorkspaceEvent): ReadonlyArray<Query.Target> =>
  WorkspaceEvent.match(event, {
    ChangedPages: () => [ListPages],
    ChangedWork: ({ pageId }) => [ListPages, GetPage.entry({ pageId })],
    ChangedPage: ({ pageId }) => [GetPage.entry({ pageId })],
    ChangedComments: ({ pageId }) => [ListCommentThreads.entry({ pageId })],
    ChangedPresence: ({ pageId }) => [GetPage.entry({ pageId })],
    ChangedDashboard: () => [GetDashboard],
    ChangedAgents: () => [ListAgents],
  });

export const staleQueries = (change: WorkspaceChange): ReadonlyArray<Query.Target> =>
  WorkspaceChange.match(change, {
    Announced: ({ event }) => announcedStale(event),
    Reconnected: () => [ListPages, GetDashboard, ListAgents, GetPage, ListCommentThreads],
  });

export class RefreshWorkspaceData extends Command.Service<RefreshWorkspaceData>()(
  "workspace/RefreshWorkspaceData",
  { args: { change: WorkspaceChange }, invalidates: ({ change }) => staleQueries(change) },
) {
  static readonly layer = this.toLayer(() => Effect.void);
}
