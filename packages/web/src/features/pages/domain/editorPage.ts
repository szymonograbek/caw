import { DraftKey, PageId } from "@caw/plugin-web/page";
import type { Page, PageEdit } from "@caw/plugin-web/page";
import { Option, Schema } from "effect";
import { Router, UiSchema } from "effect/ui";
import { ApiProblem } from "#domain/apiProblem";
import { emptyDraft } from "./newPage.ts";
import type { DraftStep } from "./pageDraft.ts";
import { PageDraft } from "./pageDraft.ts";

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

export const savedPageId = (page: EditorPage): Option.Option<PageId> =>
  EditorPage.match(page, {
    Finding: () => Option.none(),
    New: () => Option.none(),
    Saved: ({ pageId }) => Option.some(pageId),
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
