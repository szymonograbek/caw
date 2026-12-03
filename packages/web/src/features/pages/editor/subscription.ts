import { Duration, Effect, Option, Schema, Stream } from "effect";
import { Subscription } from "foldkit";
import { Message } from "./message.ts";
import type { Model } from "./model.ts";
import { Draft, PageState } from "./model.ts";

/** How long the person pauses before their text is saved. */
const saveDelay = Duration.seconds(1);

/** The text waiting to be saved, while the person may still be typing. */
const pendingDraft = (model: Model): Option.Option<string> =>
  PageState.match(model.state, {
    Loading: () => Option.none(),
    Failed: () => Option.none(),
    Open: ({ document }) =>
      Draft.match(document.draft, {
        Synced: () => Option.none(),
        Unsaved: ({ draft }) => Option.some(draft),
        Saving: () => Option.none(),
        SaveFailed: () => Option.none(),
      }),
  });

/**
 * Autosave. Every keystroke changes the pending text, which restarts this
 * Subscription's timer, so `ElapsedSaveDelay` arrives only once the person has
 * paused for `saveDelay`.
 */
export const subscriptions = Subscription.make<Model, Message>()((entry) => ({
  autosave: entry(
    { maybePendingDraft: Schema.Option(Schema.String) },
    {
      modelToDependencies: (model) => ({ maybePendingDraft: pendingDraft(model) }),
      dependenciesToStream: ({ maybePendingDraft }) =>
        Option.match(maybePendingDraft, {
          onNone: () => Stream.empty,
          onSome: () =>
            Stream.fromEffect(Effect.sleep(saveDelay).pipe(Effect.as(Message.ElapsedSaveDelay()))),
        }),
    },
  ),
}));
