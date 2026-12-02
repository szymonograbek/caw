import * as stylex from "@stylexjs/stylex";
import { Schema } from "effect";
import { CustomElement } from "foldkit";
import type { Html, HtmlBuilder } from "foldkit/html";
import { className } from "../class-name.ts";
import { color, font, shadow } from "../tokens.stylex.ts";
import { MentionAgent } from "./mentions.ts";

/** The typed binding of `<caw-page-editor>`, which `page-editor-element.ts` implements. */
export const pageEditorElement = CustomElement.define({
  tag: "caw-page-editor",
  properties: {
    markdown: Schema.String,
    agents: Schema.Array(MentionAgent),
    label: Schema.String,
    placeholder: Schema.String,
  },
  events: {
    "changed-markdown": Schema.Struct({ markdown: Schema.String }),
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
 */
export const pageEditor = <Message>(
  config: Readonly<{
    markdown: string;
    agents: ReadonlyArray<MentionAgent>;
    label: string;
    placeholder: string;
    onChange: (markdown: string) => Message;
  }>,
  h: HtmlBuilder<Message>,
): Html => {
  const editor = pageEditorElement.withMessage(h);

  return editor([
    editor.Markdown(config.markdown),
    editor.Agents(config.agents),
    editor.Label(config.label),
    editor.Placeholder(config.placeholder),
    editor.OnChangedMarkdown(({ markdown }) => config.onChange(markdown)),
    h.Class(className(styles.host)),
  ]);
};
