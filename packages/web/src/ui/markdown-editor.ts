import * as stylex from "@stylexjs/stylex";
import { Textarea } from "@foldkit/ui";
import type { Html, HtmlBuilder } from "foldkit/html";
import { className } from "./class-name.ts";
import { color, font, size, space } from "./tokens.stylex.ts";

const styles = stylex.create({
  input: {
    fieldSizing: "content",
    padding: space.none,
    borderStyle: "none",
    outline: "none",
    backgroundColor: color.transparent,
    boxSizing: "border-box",
    color: color.text,
    fontFamily: font.mono,
    fontSize: font.sizeMd,
    lineHeight: font.lineBody,
    overflowWrap: "anywhere",
    resize: "none",
    minHeight: size.editorMinHeight,
    width: size.full,
    "::placeholder": { color: color.faint },
  },
});

/** A plain-text area for Markdown that grows with what is written in it. */
export const markdownEditor = <Message>(
  config: Readonly<{
    id: string;
    label: string;
    value: string;
    placeholder: string;
    onInput: (value: string) => Message;
  }>,
  h: HtmlBuilder<Message>,
): Html =>
  Textarea.view(
    {
      id: config.id,
      value: config.value,
      placeholder: config.placeholder,
      onInput: config.onInput,
      toView: (attributes) =>
        h.textarea([
          ...attributes.textarea,
          h.AriaLabel(config.label),
          h.Spellcheck(true),
          h.Class(className(styles.input)),
        ]),
    },
    h,
  );
