import { PageId } from "@caw/plugin-web/page";
import type { Page, PageEdit } from "@caw/plugin-web/page";
import { Data, Option, Schema } from "effect";
import { Router, UiSchema } from "effect/ui";
import { ApiProblem } from "#domain/apiProblem";
import type { PageCreation } from "./newPage.ts";
import { creationOf, draftTitle, emptyDraft, isBlankDraft } from "./newPage.ts";
import type { DraftStep } from "./pageDraft.ts";
import { DraftSave, PageDraft } from "./pageDraft.ts";

/**
 * How far a draft is on its way to becoming a Page: still being written, sent to the server
 * with `sent` as its content (`maybeLeaving` holds the navigation that waits for it), or
 * refused.
 */
export const Creation = UiSchema.TaggedEnum({
  Writing: {},
  Creating: { sent: Schema.String, maybeLeaving: Schema.Option(Router.Attempt) },
  Failed: { problem: ApiProblem },
});

export type Creation = typeof Creation.Type;

/**
 * The Page in the editor: a draft that exists only here (`New`, under `maybeParentId`), or a
 * Page on the server with the person's unsaved edits (`Saved`). A draft becomes `Saved` once;
 * nothing turns a `Saved` Page back into a draft.
 */
export const EditorPage = UiSchema.TaggedEnum({
  New: { maybeParentId: Schema.Option(PageId), text: Schema.String, creation: Creation },
  Saved: { pageId: PageId, draft: PageDraft },
});

export type EditorPage = typeof EditorPage.Type;

/** What the editor opens: a new draft under `maybeParentId`, or the Page `pageId`. */
export const OpenedPage = UiSchema.TaggedEnum({
  New: { maybeParentId: Schema.Option(PageId) },
  Existing: { pageId: PageId },
});

export type OpenedPage = typeof OpenedPage.Type;

/** The editor's Page as it opens; a draft starts as `emptyDraft`. */
export const openedPage = (opened: OpenedPage): EditorPage =>
  OpenedPage.match(opened, {
    New: ({ maybeParentId }) =>
      EditorPage.New({ maybeParentId, text: emptyDraft, creation: Creation.Writing() }),
    Existing: ({ pageId }) => EditorPage.Saved({ pageId, draft: PageDraft.Synced() }),
  });

type New = Extract<EditorPage, { readonly _tag: "New" }>;

/** The next Page, and the Page to create when this step sends one. */
export interface CreationStep {
  readonly page: EditorPage;
  readonly maybeCreate: Option.Option<PageCreation>;
}

const unchanged = (page: EditorPage): CreationStep => ({ page, maybeCreate: Option.none() });

const sending = (
  page: New,
  maybeLeaving: Option.Option<Router.Attempt>,
  untitledTitle: string,
): CreationStep => {
  const creation = creationOf(page.text, page.maybeParentId, untitledTitle);

  return {
    page: EditorPage.New({
      ...page,
      creation: Creation.Creating({ sent: creation.content, maybeLeaving }),
    }),
    maybeCreate: Option.some(creation),
  };
};

export const savedPageId = (page: EditorPage): Option.Option<PageId> =>
  EditorPage.match(page, {
    New: () => Option.none(),
    Saved: ({ pageId }) => Option.some(pageId),
  });

/**
 * Whether leaving now must wait: the draft has something in it that is not on the server yet.
 * A refused draft lets the person go; its notice told them it was not saved.
 */
export const mustCreateBeforeLeaving = (page: EditorPage): boolean =>
  EditorPage.match(page, {
    New: ({ text, creation }) =>
      Creation.match(creation, {
        Writing: () => !isBlankDraft(text),
        Creating: () => true,
        Failed: () => false,
      }),
    Saved: () => false,
  });

/**
 * The person typed in a draft. A refusal stays on screen while they type: only Try again or
 * leaving the title again sends the draft again.
 */
export const typedDraft = (page: New, text: string): New => EditorPage.New({ ...page, text });

/** The person left the title: a draft with a title becomes a Page. */
export const leftTitle = (page: EditorPage, untitledTitle: string): CreationStep =>
  EditorPage.match(page, {
    Saved: () => unchanged(page),
    New: (draft) =>
      Creation.match(draft.creation, {
        Writing: () =>
          Option.isSome(draftTitle(draft.text))
            ? sending(draft, Option.none(), untitledTitle)
            : unchanged(page),
        Creating: () => unchanged(page),
        Failed: () =>
          Option.isSome(draftTitle(draft.text))
            ? sending(draft, Option.none(), untitledTitle)
            : unchanged(page),
      }),
  });

/**
 * The person pressed the refusal's action. `NotFound` means the Page it went under is gone,
 * so it is created at the top level instead; any other refusal is sent again as it was. A
 * draft emptied since the refusal has nothing to create, so it goes back to being written.
 */
export const retriedCreate = (page: EditorPage, untitledTitle: string): CreationStep =>
  EditorPage.match(page, {
    Saved: () => unchanged(page),
    New: (draft) => {
      if (!Creation.guards.Failed(draft.creation)) {
        return unchanged(page);
      }

      if (isBlankDraft(draft.text)) {
        return unchanged(EditorPage.New({ ...draft, creation: Creation.Writing() }));
      }

      const parentGone = draft.creation.problem === "NotFound";

      return sending(
        parentGone ? EditorPage.New({ ...draft, maybeParentId: Option.none() }) : draft,
        Option.none(),
        untitledTitle,
      );
    },
  });

/**
 * What a navigation away does: create the draft first and go once it exists, keep waiting
 * for the create already sent, or go now when there is nothing to create.
 */
export type Leaving = Data.TaggedEnum<{
  Go: {};
  Wait: { readonly page: EditorPage };
  Create: { readonly page: EditorPage; readonly creation: PageCreation };
}>;

export const Leaving = Data.taggedEnum<Leaving>();

export const requestedLeave = (
  page: EditorPage,
  attempt: Router.Attempt,
  untitledTitle: string,
): Leaving => {
  const go = Leaving.Go();

  return EditorPage.match(page, {
    Saved: () => go,
    New: (draft) =>
      Creation.match(draft.creation, {
        Writing: (): Leaving => {
          if (isBlankDraft(draft.text)) {
            return go;
          }

          const step = sending(draft, Option.some(attempt), untitledTitle);

          return Option.match(step.maybeCreate, {
            onNone: () => go,
            onSome: (creation) => Leaving.Create({ page: step.page, creation }),
          });
        },
        Creating: ({ sent }): Leaving =>
          Leaving.Wait({
            page: EditorPage.New({
              ...draft,
              creation: Creation.Creating({ sent, maybeLeaving: Option.some(attempt) }),
            }),
          }),
        Failed: () => go,
      }),
  });
};

/**
 * The server created the draft as `created`. The editor carries on with it as a saved Page,
 * and whatever the server does not hold yet is an edit to save: what the person typed while
 * the Page was created or, when they are leaving, the content sent with the create if the
 * server did not take it all. A leaving draft's content may have a heading the draft lacks
 * (`creationOf`), so it is compared as sent.
 */
export const createdPage = (
  page: EditorPage,
  created: Page,
): Option.Option<{
  readonly page: EditorPage;
  readonly maybeLeaving: Option.Option<Router.Attempt>;
}> =>
  EditorPage.match(page, {
    Saved: () => Option.none(),
    New: (draft) =>
      Creation.match(draft.creation, {
        Writing: () => Option.none(),
        Failed: () => Option.none(),
        Creating: ({ sent, maybeLeaving }) => {
          const wanted = Option.isSome(maybeLeaving) ? sent : draft.text;

          return Option.some({
            page: EditorPage.Saved({
              pageId: created.id,
              draft:
                wanted === created.content
                  ? PageDraft.Synced()
                  : PageDraft.Edited({
                      base: created.content,
                      text: wanted,
                      save: DraftSave.Waiting(),
                    }),
            }),
            maybeLeaving,
          });
        },
      }),
  });

/** The server refused the draft: it stays a draft, with the problem to show. */
export const createFailed = (page: EditorPage, problem: ApiProblem): EditorPage =>
  EditorPage.match(page, {
    Saved: () => page,
    New: (draft) =>
      Creation.guards.Creating(draft.creation)
        ? EditorPage.New({ ...draft, creation: Creation.Failed({ problem }) })
        : page,
  });

/** The next Page after a step of a saved Page's edits, and the save that step sends. */
export interface SavedStep {
  readonly page: EditorPage;
  readonly maybeSave: Option.Option<{ readonly pageId: PageId; readonly edit: PageEdit }>;
}

/** Applies `step` to a saved Page's edits. A draft has no saved edits, so it stays as it is. */
export const stepSaved = (page: EditorPage, step: (draft: PageDraft) => DraftStep): SavedStep =>
  EditorPage.match(page, {
    New: () => ({ page, maybeSave: Option.none() }),
    Saved: ({ pageId, draft }) => {
      const next = step(draft);

      return {
        page: EditorPage.Saved({ pageId, draft: next.draft }),
        maybeSave: Option.map(next.maybeSave, (edit) => ({ pageId, edit })),
      };
    },
  });
