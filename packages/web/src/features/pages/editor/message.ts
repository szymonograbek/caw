import { Page, PageId, PageWork, PresentAgent } from "@caw/plugin-web/page";
import { CommentAnchor, ThreadId } from "@caw/plugin-web/page-comment";
import { Schema } from "effect";
import { Command } from "foldkit";
import { defineMessageUnion } from "foldkit/message";
import { ApiProblem } from "../../../runtime/api-problem.ts";
import { Message as CommentsMessage } from "../comments/message.ts";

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
  ClickedAddSubpage: {},
  ClickedMenu: {},
  /** Caw said the Page's content changed, by an Agent or by a save. */
  ChangedPage: {},
  ChangedWork: { work: PageWork },
  ChangedPresence: { present: Schema.Array(PresentAgent) },
  /** The person selected text in the Page and chose Comment. */
  RequestedComment: { anchor: CommentAnchor },
  /** The person clicked a thread's quote in the Page's text. */
  ClickedHighlight: { threadId: ThreadId },
  /** The editor found the threads' quotes again; those of `detached` are gone. */
  PlacedHighlights: { detached: Schema.Array(ThreadId) },
  GotCommentsMessage: { message: CommentsMessage },
});

export type Message = typeof Message.Type;

/** Asks the parent for what it owns: the New page dialog, and the navigation. */
export const OutMessage = defineMessageUnion({
  RequestedSubpage: { parentId: PageId },
  RequestedNavigation: {},
});

export type OutMessage = typeof OutMessage.Type;
