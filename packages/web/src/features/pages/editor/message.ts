import { Page, PageId, PageWork } from "@caw/plugin-web/page";
import { Schema } from "effect";
import { Command } from "foldkit";
import { defineMessageUnion } from "foldkit/message";
import { ApiProblem } from "../../../runtime/api-problem.ts";
import { Mode } from "./model.ts";

export const Message = defineMessageUnion({
  SucceededLoadPage: { page: Page },
  FailedLoadPage: { pageId: PageId, problem: ApiProblem },
  CompletedCancelLoadPage: { outcome: Command.Interruptible.Outcome },
  ClickedRetryLoad: {},
  UpdatedDraft: { value: Schema.String },
  /** The person stopped typing long enough for their text to be saved. */
  ElapsedSaveDelay: {},
  SucceededSavePage: { page: Page },
  FailedSavePage: { pageId: PageId, problem: ApiProblem },
  ClickedRetrySave: {},
  ClickedMode: { mode: Mode },
  ClickedAddSubpage: {},
  ClickedMenu: {},
  /** Caw said the Page's content changed, by an Agent or by a save. */
  ChangedPage: {},
  ChangedWork: { work: PageWork },
});

export type Message = typeof Message.Type;

/** Asks the parent for what it owns: the New page dialog, and the navigation. */
export const OutMessage = defineMessageUnion({
  RequestedSubpage: { parentId: PageId },
  RequestedNavigation: {},
});

export type OutMessage = typeof OutMessage.Type;
