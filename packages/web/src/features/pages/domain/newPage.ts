import { newPageContent } from "@caw/plugin-web/page";
import type { DraftKey, NewPage, PageId } from "@caw/plugin-web/page";
import { msg } from "@lingui/core/macro";
import { Option } from "effect";

/*
 * A new Page starts as a draft in the browser: Markdown whose first line is the title
 * heading. Nothing is sent until the person names it or leaves it with something written,
 * in the app or by closing the tab. Its key, made up when the person starts it, names it in
 * every request that creates it.
 */

/** The placeholder of an empty title, and the title of a Page left without one. */
export const untitled = msg`Untitled`;

/** The Markdown a draft starts with: an empty title, as a Page titled "" would be written. */
export const emptyDraft = newPageContent("");

/** The first line when it is a level 1 heading, with or without text: the draft's title line. */
const titleLine = /^#(?:[ \t]+(.*?))?[ \t]*(?:\n|$)/u;

/**
 * The draft's title: the text of its first line when that is a `# ` heading with something
 * other than spaces in it.
 */
export const draftTitle = (text: string): Option.Option<string> =>
  Option.fromNullishOr(titleLine.exec(text)?.[1]).pipe(
    Option.filter((title) => title.trim() !== ""),
  );

/** Everything after the title line, or the whole text when it has none. */
const bodyOf = (text: string): string => {
  const line = titleLine.exec(text);

  return line === null ? text : text.slice(line[0].length);
};

/** Whether the person has written nothing yet: no title and no body. */
export const isBlankDraft = (text: string): boolean =>
  Option.isNone(draftTitle(text)) && bodyOf(text).trim() === "";

/** What becomes of a draft: `POST /pages` with `title` under `parentId`, holding `content`. */
export interface PageCreation {
  readonly title: string;
  readonly parentId: Option.Option<PageId>;
  readonly draft: DraftKey;
  readonly content: string;
}

/** A draft as `creationOf` reads it: its text, where it goes, and its key. */
export interface DraftText {
  readonly text: string;
  readonly maybeParentId: Option.Option<PageId>;
  readonly draftKey: DraftKey;
}

/**
 * The Page a non-blank draft becomes. A draft with only a body gets `untitledTitle` as its
 * heading, so the Page's title is that rather than its id.
 */
export const creationOf = (
  { text, maybeParentId, draftKey }: DraftText,
  untitledTitle: string,
): PageCreation =>
  Option.match(draftTitle(text), {
    onSome: (title) => ({ title, parentId: maybeParentId, draft: draftKey, content: text }),
    onNone: () => ({
      title: untitledTitle,
      parentId: maybeParentId,
      draft: draftKey,
      content: `${newPageContent(untitledTitle)}${bodyOf(text).replace(/^\s*\n/u, "")}`,
    }),
  });

/**
 * The request that creates `creation`. `base` is the content an earlier request for the
 * same draft carried, or the content itself when there was none: Caw saves what this one
 * holds beyond `base` on a Page the draft already became.
 */
export const createRequest = (creation: PageCreation, base: string): NewPage => ({
  title: creation.title,
  parentId: creation.parentId,
  content: Option.some({ base, text: creation.content }),
  draft: Option.some(creation.draft),
});
