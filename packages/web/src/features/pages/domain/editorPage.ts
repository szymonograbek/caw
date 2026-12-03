import { DraftKey, PageId } from "@caw/plugin-web/page";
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
 * The Page in the editor: a draft that exists only here (`New`, under `maybeParentId`), a
 * reopened draft while Caw says whether it already became a Page (`Finding`), or a Page on the
 * server with the person's unsaved edits (`Saved`). A draft becomes `Saved` once; nothing
 * turns a `Saved` Page back into a draft.
 */
export const EditorPage = UiSchema.TaggedEnum({
  Finding: { draftKey: DraftKey, maybeParentId: Schema.Option(PageId) },
  New: {
    draftKey: DraftKey,
    maybeParentId: Schema.Option(PageId),
    text: Schema.String,
    creation: Creation,
  },
  Saved: { pageId: PageId, draft: PageDraft },
});

export type EditorPage = typeof EditorPage.Type;

/**
 * What the editor opens: a draft under `maybeParentId` that the person just started, so no
 * Page can have its key yet (`New`); a draft's address opened again, by a reload, history or
 * a link, whose draft may be a Page by now (`Reopened`); or the Page `pageId`.
 */
export const OpenedPage = UiSchema.TaggedEnum({
  New: { draftKey: DraftKey, maybeParentId: Schema.Option(PageId) },
  Reopened: { draftKey: DraftKey, maybeParentId: Schema.Option(PageId) },
  Existing: { pageId: PageId },
});

export type OpenedPage = typeof OpenedPage.Type;

const blankDraft = (draftKey: DraftKey, maybeParentId: Option.Option<PageId>) =>
  EditorPage.New({ draftKey, maybeParentId, text: emptyDraft, creation: Creation.Writing() });

/** The editor's Page as it opens; a draft starts as `emptyDraft`. */
export const openedPage = (opened: OpenedPage): EditorPage =>
  OpenedPage.match(opened, {
    New: ({ draftKey, maybeParentId }) => blankDraft(draftKey, maybeParentId),
    Reopened: ({ draftKey, maybeParentId }) => EditorPage.Finding({ draftKey, maybeParentId }),
    Existing: ({ pageId }) => EditorPage.Saved({ pageId, draft: PageDraft.Synced() }),
  });

/**
 * Caw answered which Page a reopened draft became, if any: the editor opens that Page, or
 * the blank draft the person left. Only a `Finding` draft waits for that answer.
 */
export const foundDraft = (page: EditorPage, maybeFound: Option.Option<Page>): EditorPage =>
  EditorPage.match(page, {
    Finding: ({ draftKey, maybeParentId }) =>
      Option.match(maybeFound, {
        onNone: () => blankDraft(draftKey, maybeParentId),
        onSome: (found) => EditorPage.Saved({ pageId: found.id, draft: PageDraft.Synced() }),
      }),
    New: () => page,
    Saved: () => page,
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
  const creation = creationOf(page, untitledTitle);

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
    Finding: () => Option.none(),
    New: () => Option.none(),
    Saved: ({ pageId }) => Option.some(pageId),
  });

/**
 * Whether leaving now must wait: the draft has something in it that is not on the server yet.
 * A refused draft lets the person go; its notice told them it was not saved.
 */
export const mustCreateBeforeLeaving = (page: EditorPage): boolean =>
  EditorPage.match(page, {
    Finding: () => false,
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
    Finding: () => unchanged(page),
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
    Finding: () => unchanged(page),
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
    Finding: () => go,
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
    Finding: () => Option.none(),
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
    Finding: () => page,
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
    Finding: () => ({ page, maybeSave: Option.none() }),
    New: () => ({ page, maybeSave: Option.none() }),
    Saved: ({ pageId, draft }) => {
      const next = step(draft);

      return {
        page: EditorPage.Saved({ pageId, draft: next.draft }),
        maybeSave: Option.map(next.maybeSave, (edit) => ({ pageId, edit })),
      };
    },
  });
