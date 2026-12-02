import * as stylex from "@stylexjs/stylex";
import type { Html, HtmlBuilder } from "foldkit/html";
import { className } from "./class-name.ts";
import { color, font, space } from "./tokens.stylex.ts";

const styles = stylex.create({
  hint: {
    margin: space.none,
    color: color.faint,
    fontSize: font.sizeMd,
    lineHeight: font.lineBody,
  },
});

/** A quiet line that says what goes where nothing is yet. */
export const hintText = <Message>(text: string, h: HtmlBuilder<Message>): Html =>
  h.p([h.Class(className(styles.hint))], [text]);
