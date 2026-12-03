import type { PageEdit } from "@caw/plugin-web/page";
import { Option, Schema } from "effect";
import { UiSchema } from "effect/ui";
import { ApiProblem } from "#domain/apiProblem";

export const DraftSave = UiSchema.TaggedEnum({
  Waiting: {},
  Saving: { sent: Schema.String },
  Failed: { problem: ApiProblem },
});

export type DraftSave = typeof DraftSave.Type;

export const PageDraft = UiSchema.TaggedEnum({
  Synced: {},
  Edited: { base: Schema.String, text: Schema.String, save: DraftSave },
});

export type PageDraft = typeof PageDraft.Type;

type Edited = Extract<PageDraft, { readonly _tag: "Edited" }>;

export interface DraftStep {
  readonly draft: PageDraft;
  readonly maybeSave: Option.Option<PageEdit>;
}

const unchanged = (draft: PageDraft): DraftStep => ({ draft, maybeSave: Option.none() });

const editedWith = (edited: Edited, save: DraftSave, text = edited.text): PageDraft =>
  PageDraft.Edited({ base: edited.base, text, save });

const sending = (edited: Edited): DraftStep => ({
  draft: editedWith(edited, DraftSave.Saving({ sent: edited.text })),
  maybeSave: Option.some({ base: edited.base, text: edited.text }),
});

export const shownText = (draft: PageDraft, serverText: string): string =>
  PageDraft.match(draft, {
    Synced: () => serverText,
    Edited: ({ text }) => text,
  });

export const typed = (draft: PageDraft, serverText: string, value: string): PageDraft =>
  PageDraft.match(draft, {
    Synced: () =>
      value === serverText
        ? draft
        : PageDraft.Edited({ base: serverText, text: value, save: DraftSave.Waiting() }),
    Edited: (edited) =>
      DraftSave.match(edited.save, {
        Waiting: () => editedWith(edited, edited.save, value),
        Saving: () => editedWith(edited, edited.save, value),
        Failed: () => editedWith(edited, DraftSave.Waiting(), value),
      }),
  });

export const pausedTyping = (draft: PageDraft): DraftStep =>
  PageDraft.match(draft, {
    Synced: () => unchanged(draft),
    Edited: (edited) =>
      DraftSave.match(edited.save, {
        Waiting: () => sending(edited),
        Saving: () => unchanged(draft),
        Failed: () => unchanged(draft),
      }),
  });

export const retriedSave = (draft: PageDraft): DraftStep =>
  PageDraft.match(draft, {
    Synced: () => unchanged(draft),
    Edited: (edited) =>
      DraftSave.match(edited.save, {
        Waiting: () => unchanged(draft),
        Saving: () => unchanged(draft),
        Failed: () => sending(edited),
      }),
  });

export const saved = (draft: PageDraft): PageDraft =>
  PageDraft.match(draft, {
    Synced: () => draft,
    Edited: (edited) =>
      DraftSave.match(edited.save, {
        Waiting: () => draft,
        Saving: ({ sent }) =>
          edited.text === sent
            ? PageDraft.Synced()
            : PageDraft.Edited({ base: sent, text: edited.text, save: DraftSave.Waiting() }),
        Failed: () => draft,
      }),
  });

export const saveFailed = (draft: PageDraft, problem: ApiProblem): PageDraft =>
  PageDraft.match(draft, {
    Synced: () => draft,
    Edited: (edited) =>
      DraftSave.match(edited.save, {
        Waiting: () => draft,
        Saving: () => editedWith(edited, DraftSave.Failed({ problem })),
        Failed: () => draft,
      }),
  });

export const waitingText = (draft: PageDraft): Option.Option<string> =>
  PageDraft.match(draft, {
    Synced: () => Option.none(),
    Edited: ({ text, save }) =>
      DraftSave.guards.Waiting(save) ? Option.some(text) : Option.none(),
  });

/**
 * The edit to send when the person leaves the Page, by another route or by closing the tab:
 * whatever Caw may not have yet. A save on its way may not land, as the browser drops it with
 * the tab, so its text goes again; Caw changes nothing for an edit it already holds. Text typed
 * since that save is sent against what it sent, so it never repeats the words that save carries.
 */
export const editOnLeave = (draft: PageDraft): Option.Option<PageEdit> =>
  PageDraft.match(draft, {
    Synced: () => Option.none(),
    Edited: ({ base, text, save }) =>
      DraftSave.match(save, {
        Waiting: () => Option.some({ base, text }),
        Saving: ({ sent }) => Option.some({ base: text === sent ? base : sent, text }),
        Failed: () => Option.some({ base, text }),
      }),
  });
