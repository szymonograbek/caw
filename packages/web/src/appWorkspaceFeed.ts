import { Effect, Schedule, Stream } from "effect";
import { Subscription } from "effect/ui";
import { RefreshWorkspaceData, WorkspaceChange } from "#queries/workspaceChanges";
import { AppDef } from "./appDef.ts";
import { AppMessage, WorkspaceFeedState } from "./appModel.ts";
import { CawApi, WorkspaceFeed } from "./services/CawApi.ts";

/** The daemon's workspace events, reconnecting two seconds after the feed drops. */
export const workspaceFeed = Subscription.make(
  "workspaceFeed",
  Stream.unwrap(
    Effect.gen(function* () {
      const api = yield* CawApi;

      return api.workspaceFeed.pipe(
        Stream.map((feed) =>
          WorkspaceFeed.$match(feed, {
            Opened: () => AppMessage.ConnectedWorkspaceFeed(),
            Received: ({ event }) => AppMessage.ReceivedWorkspaceEvent({ event }),
          }),
        ),
        Stream.concat(Stream.make(AppMessage.LostWorkspaceFeed())),
        Stream.catchTag("ApiError", () => Stream.make(AppMessage.LostWorkspaceFeed())),
        Stream.repeat(Schedule.spaced("2 seconds")),
      );
    }),
  ),
);

/** How the App follows the feed: refreshing what an event changed, and everything after a drop. */
export const workspaceFeedUpdates = {
  ConnectedWorkspaceFeed: AppDef.update("ConnectedWorkspaceFeed", ($) => {
    const wasLost = WorkspaceFeedState.guards.Lost($.model.workspaceFeed);
    const live = $.evolve({ workspaceFeed: () => WorkspaceFeedState.Live() });

    return wasLost
      ? live.run(RefreshWorkspaceData.make({ change: WorkspaceChange.Reconnected() }))
      : live;
  }),
  LostWorkspaceFeed: AppDef.update("LostWorkspaceFeed", ($) =>
    $.evolve({ workspaceFeed: () => WorkspaceFeedState.Lost() }),
  ),
  ReceivedWorkspaceEvent: AppDef.update("ReceivedWorkspaceEvent", ($, { event }) =>
    $.run(RefreshWorkspaceData.make({ change: WorkspaceChange.Announced({ event }) })),
  ),
};
