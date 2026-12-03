import * as stylex from "@stylexjs/stylex";
import { Schema } from "effect";
import { CustomElement } from "foldkit";
import type { Html, HtmlBuilder } from "foldkit/html";
import { className } from "../class-name.ts";
import { color, font, shadow } from "../tokens.stylex.ts";
import { Highlight } from "./highlights.ts";
import { MentionAgent } from "./mentions.ts";
import type { TextAnchor } from "./text-anchor.ts";
import { TextAnchor as TextAnchorSchema } from "./text-anchor.ts";

/** The typed binding of `<caw-page-editor>`, which `page-editor-element.ts` implements. */
export const pageEditorElement = CustomElement.define({
  tag: "caw-page-editor",
  properties: {
    markdown: Schema.String,
    agents: Schema.Array(MentionAgent),
    label: Schema.String,
    placeholder: Schema.String,
    highlights: Schema.Array(Highlight),
    commentLabel: Schema.String,
  },
  events: {
    "changed-markdown": Schema.Struct({ markdown: Schema.String }),
    "requested-comment": Schema.Struct({ anchor: TextAnchorSchema }),
    "selected-highlight": Schema.Struct({ id: Schema.String }),
    "placed-highlights": Schema.Struct({ missing: Schema.Array(Schema.String) }),
  },
});

// Crepe paints its menus, toolbar and code blocks with these custom properties.
const styles = stylex.create({
  host: {
    "--crepe-base-font-size": font.sizeMd,
    "--crepe-color-background": color.transparent,
    "--crepe-color-hover": color.hover,
    "--crepe-color-inline-area": color.raised,
    "--crepe-color-inline-code": color.text,
    "--crepe-color-inverse": color.inverse,
    "--crepe-color-on-background": color.text,
    "--crepe-color-on-inverse": color.onInverse,
    "--crepe-color-on-secondary": color.text,
    "--crepe-color-on-surface": color.text,
    "--crepe-color-on-surface-variant": color.muted,
    "--crepe-color-outline": color.borderStrong,
    "--crepe-color-primary": color.focus,
    "--crepe-color-secondary": color.selected,
    "--crepe-color-selected": color.selected,
    "--crepe-color-surface": color.surface,
    "--crepe-color-surface-low": color.raised,
    "--crepe-font-code": font.mono,
    "--crepe-font-default": font.sans,
    "--crepe-font-title": font.sans,
    "--crepe-shadow-1": shadow.dialog,
    "--crepe-shadow-2": shadow.dialog,
    display: "block",
  },
});

/**
 * A Page's Markdown, edited in place as a document: blocks with a handle to
 * move them and a `/` menu to add them, a toolbar for selected text, and
 * Agents suggested on `@`. `onChange` gets the Markdown after each edit; a
 * new `markdown` replaces what the editor shows only when it differs from the
 * text the editor last reported.
 *
 * `highlights` mark quotes in the text, found again after every edit; the
 * person clicks one to `onSelectHighlight` it, and `onPlaceHighlights` gets
 * the ids of those whose quote is gone. A Comment action in the selection
 * toolbar, and Mod-Alt-M, send `onRequestComment` the anchor of the selection.
 */
export const pageEditor = <Message>(
  config: Readonly<{
    markdown: string;
    agents: ReadonlyArray<MentionAgent>;
    label: string;
    placeholder: string;
    highlights: ReadonlyArray<Highlight>;
    commentLabel: string;
    onChange: (markdown: string) => Message;
    onRequestComment: (anchor: TextAnchor) => Message;
    onSelectHighlight: (id: string) => Message;
    onPlaceHighlights: (missing: ReadonlyArray<string>) => Message;
  }>,
  h: HtmlBuilder<Message>,
): Html => {
  const editor = pageEditorElement.withMessage(h);

  return editor([
    editor.Markdown(config.markdown),
    editor.Agents(config.agents),
    editor.Label(config.label),
    editor.Placeholder(config.placeholder),
    editor.Highlights(config.highlights),
    editor.CommentLabel(config.commentLabel),
    editor.OnChangedMarkdown(({ markdown }) => config.onChange(markdown)),
    editor.OnRequestedComment(({ anchor }) => config.onRequestComment(anchor)),
    editor.OnSelectedHighlight(({ id }) => config.onSelectHighlight(id)),
    editor.OnPlacedHighlights(({ missing }) => config.onPlaceHighlights(missing)),
    h.Class(className(styles.host)),
  ]);
};
