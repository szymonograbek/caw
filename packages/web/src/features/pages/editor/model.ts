import { PageId, PageWork, PresentAgent } from "@caw/plugin-web/page";
import { Schema } from "effect";
import { defineTaggedUnion } from "foldkit/schema";
import { ApiProblem } from "../../../runtime/api-problem.ts";
import { Refresh } from "../../../shared/refresh.ts";
import * as Comments from "../comments/model.ts";

/**
 * The person's text and how it stands against Caw's copy of the Page. `base` is
 * always the server text the person's edits started from: a save sends it with
 * the text, so the server can apply the person's edit on top of whatever an
 * Agent wrote since instead of overwriting it.
 */
export const Draft = defineTaggedUnion({
  /** On screen is what Caw has. `reload` follows an Agent's change to the Page. */
  Synced: { text: Schema.String, reload: Refresh },
  /** The person typed; the save starts once they pause. */
  Unsaved: { base: Schema.String, draft: Schema.String },
  /** `sent` is on its way; `draft` is on screen, and may have moved on since. */
  Saving: { base: Schema.String, sent: Schema.String, draft: Schema.String },
  /** The save failed; the text waits for a retry or the person's next keystroke. */
  SaveFailed: { base: Schema.String, draft: Schema.String, problem: ApiProblem },
});

export type Draft = typeof Draft.Type;

/** An open Page. */
export const Document = Schema.Struct({
  title: Schema.String,
  parentId: Schema.Option(PageId),
  work: PageWork,
  /** Agents looking at the Page now, in the order they arrived. */
  present: Schema.Array(PresentAgent),
  draft: Draft,
});

export type Document = typeof Document.Type;

export const PageState = defineTaggedUnion({
  Loading: {},
  Failed: { problem: ApiProblem },
  Open: { document: Document },
});

export type PageState = typeof PageState.Type;

/** One Page, open in the editor, with the comments beside it, which load on their own. */
export const Model = Schema.Struct({ pageId: PageId, state: PageState, comments: Comments.Model });

export type Model = typeof Model.Type;

/** The text on screen. */
export const draftText = (draft: Draft): string =>
  Draft.match(draft, {
    Synced: ({ text }) => text,
    Unsaved: ({ draft: text }) => text,
    Saving: ({ draft: text }) => text,
    SaveFailed: ({ draft: text }) => text,
  });
