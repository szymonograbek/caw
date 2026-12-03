import { Effect, Schedule, Stream } from "effect";
import { Subscription } from "foldkit";
import { subscriptions as chatSubscriptions } from "./features/chat/subscription.ts";
import { subscriptions as editorSubscriptions } from "./features/pages/editor/subscription.ts";
import { CawApi, WorkspaceFeed } from "./runtime/caw-api.ts";
import { Message } from "./message.ts";
import type { Model } from "./model.ts";

/** How long to wait before reconnecting a dropped stream. */
const reconnectDelay = "2 seconds";

/**
 * One connection: `ConnectedWorkspaceFeed` once it opens, then a Message per
 * event, and `LostWorkspaceFeed` when it fails or the daemon closes it.
 */
const connectOnce = (api: CawApi["Service"]) =>
  api.workspaceFeed.pipe(
    Stream.map((feed) =>
      WorkspaceFeed.$match(feed, {
        Opened: () => Message.ConnectedWorkspaceFeed(),
        Received: ({ event }) => Message.ReceivedWorkspaceEvent({ event }),
      }),
    ),
    Stream.concat(Stream.make(Message.LostWorkspaceFeed())),
    Stream.catchTag("ApiError", () => Stream.make(Message.LostWorkspaceFeed())),
  );

/** The workspace's live stream: Page and Dashboard changes, for as long as the app is open. */
const workspaceSubscriptions = Subscription.make<Model, Message, CawApi>()((entry) => ({
  workspaceFeed: entry(
    {},
    {
      modelToDependencies: () => ({}),
      dependenciesToStream: () =>
        Stream.unwrap(
          Effect.gen(function* () {
            const api = yield* CawApi;

            return connectOnce(api).pipe(Stream.repeat(Schedule.spaced(reconnectDelay)));
          }),
        ),
    },
  ),
}));

export const subscriptions = Subscription.aggregate(
  Subscription.lift(chatSubscriptions)<Model, Message>({
    read: (model) => model.maybeChat,
    toParentMessage: (message) => Message.GotChatMessage({ message }),
  }),
  Subscription.lift(editorSubscriptions)<Model, Message>({
    read: (model) => model.maybePage,
    toParentMessage: (message) => Message.GotEditorMessage({ message }),
  }),
  workspaceSubscriptions,
);
