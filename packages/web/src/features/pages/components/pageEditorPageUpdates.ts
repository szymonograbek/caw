import { Command, Router } from "effect/ui";
import { Option } from "effect";
import { loadedValue, loadStateOf } from "#domain/loadState";
import { i18nFor } from "../../../i18n/i18n.ts";
import type { Locale } from "../../../i18n/locales.ts";
import type { CreationStep } from "../domain/draftCreation.ts";
import {
  createdPage,
  createFailed,
  leftTitle,
  Leaving,
  requestedLeave,
  retriedCreate,
  typedDraft,
} from "../domain/draftCreation.ts";
import type { SavedStep } from "../domain/editorPage.ts";
import { EditorPage, foundDraft, savedPageId, stepSaved } from "../domain/editorPage.ts";
import { untitled } from "../domain/newPage.ts";
import { pausedTyping, retriedSave, saved, saveFailed, typed } from "../domain/pageDraft.ts";
import { createPage, ReloadPage, savePage } from "./pageEditorCommands.ts";
import { PageEditorDef } from "./pageEditorDef.ts";
import { PageEditorEvents } from "./pageEditorMessage.ts";

const saveCommands = (step: SavedStep) =>
  Option.toArray(Option.map(step.maybeSave, ({ pageId, edit }) => savePage(pageId, edit)));

const createCommands = (step: CreationStep) =>
  Option.toArray(Option.map(step.maybeCreate, createPage));

/**
 * The title a draft left without one gets. It is written into the Page, so it is in the
 * person's language, like the text they type.
 */
const untitledIn = (locale: Locale) => i18nFor(locale)._(untitled);

const goOn = (attempt: Router.Attempt) => Router.Retry.make({ attempt }).pipe(Command.asNoop);

/** How the editor handles the Page itself: loading it, typing in it, creating a draft and saving. */
export const pageUpdates = {
  ClickedRetryLoad: PageEditorDef.update("ClickedRetryLoad", ($) =>
    Option.match(savedPageId($.model.page), {
      onNone: () => $.model,
      onSome: (pageId) => $.run(ReloadPage.make({ pageId })),
    }),
  ),
  SucceededFindDraftPage: PageEditorDef.update("SucceededFindDraftPage", ($, { maybePage }) => {
    const next = $.evolve({ page: foundDraft($.model.page, maybePage) });

    // The draft is a Page already: the app gives that Page the draft's address, as it does
    // for a draft created here.
    return Option.match(maybePage, {
      onNone: () => next,
      onSome: (page) =>
        EditorPage.guards.Finding($.model.page)
          ? next.emit(
              PageEditorEvents.CreatedPage({ pageId: page.id, maybeLeaving: Option.none() }),
            )
          : next,
    });
  }),
  // Caw did not say, so the person gets their blank draft back. Creating it later names the
  // same key, so Caw still makes no second Page of it.
  FailedFindDraftPage: PageEditorDef.update("FailedFindDraftPage", ($) =>
    $.evolve({ page: foundDraft($.model.page, Option.none()) }),
  ),
  ChangedMarkdown: PageEditorDef.update("ChangedMarkdown", ($, { markdown }) =>
    EditorPage.match($.model.page, {
      Finding: () => $.model,
      New: (draft) => $.evolve({ page: typedDraft(draft, markdown) }),
      Saved: ({ pageId, draft }) =>
        Option.match(loadedValue(loadStateOf($.queries.page)), {
          onNone: () => $.model,
          onSome: (page) =>
            $.evolve({
              page: EditorPage.Saved({ pageId, draft: typed(draft, page.content, markdown) }),
            }),
        }),
    }),
  ),
  LeftTitle: PageEditorDef.update("LeftTitle", ($) => {
    const step = leftTitle($.model.page, untitledIn($.props.locale));

    return $.evolve({ page: step.page }).run(...createCommands(step));
  }),
  RequestedLeave: PageEditorDef.update("RequestedLeave", ($, { attempt }) => {
    const leaving = requestedLeave($.model.page, attempt, untitledIn($.props.locale));

    return Leaving.$match(leaving, {
      Go: () => $.run(goOn(attempt)),
      Wait: ({ page }) => $.evolve({ page }),
      Create: ({ page, creation }) => $.evolve({ page }).run(createPage(creation)),
    });
  }),
  SucceededCreatePage: PageEditorDef.update("SucceededCreatePage", ($, { page }) =>
    Option.match(createdPage($.model.page, page), {
      onNone: () => $.model,
      onSome: (created) =>
        $.evolve({ page: created.page }).emit(
          PageEditorEvents.CreatedPage({ pageId: page.id, maybeLeaving: created.maybeLeaving }),
        ),
    }),
  ),
  FailedCreatePage: PageEditorDef.update("FailedCreatePage", ($, { problem }) =>
    $.evolve({ page: createFailed($.model.page, problem) }),
  ),
  ClickedRetryCreate: PageEditorDef.update("ClickedRetryCreate", ($) => {
    const step = retriedCreate($.model.page, untitledIn($.props.locale));

    return $.evolve({ page: step.page }).run(...createCommands(step));
  }),
  ElapsedSaveDelay: PageEditorDef.update("ElapsedSaveDelay", ($) => {
    const step = stepSaved($.model.page, pausedTyping);

    return $.evolve({ page: step.page }).run(...saveCommands(step));
  }),
  SucceededSavePage: PageEditorDef.update("SucceededSavePage", ($) =>
    $.evolve({
      page: stepSaved($.model.page, (draft) => ({
        draft: saved(draft),
        maybeSave: Option.none(),
      })).page,
    }),
  ),
  FailedSavePage: PageEditorDef.update("FailedSavePage", ($, { problem }) =>
    $.evolve({
      page: stepSaved($.model.page, (draft) => ({
        draft: saveFailed(draft, problem),
        maybeSave: Option.none(),
      })).page,
    }),
  ),
  ClickedRetrySave: PageEditorDef.update("ClickedRetrySave", ($) => {
    const step = stepSaved($.model.page, retriedSave);

    return $.evolve({ page: step.page }).run(...saveCommands(step));
  }),
};
