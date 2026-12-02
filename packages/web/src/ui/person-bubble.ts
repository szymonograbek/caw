import * as stylex from "@stylexjs/stylex";
import type { Html, HtmlBuilder } from "foldkit/html";
import { className } from "./class-name.ts";
import { color, font, radius, size, space } from "./tokens.stylex.ts";

const styles = stylex.create({
  row: {
    display: "flex",
    justifyContent: "flex-end",
  },
  bubble: {
    borderRadius: radius.bubble,
    paddingBlock: space.sm,
    paddingInline: space.lg,
    backgroundColor: color.raised,
    color: color.text,
    fontSize: font.sizeMd,
    lineHeight: font.lineBody,
    overflowWrap: "anywhere",
    whiteSpace: "pre-wrap",
    maxWidth: size.bubble,
  },
});

/** What the person wrote, right-aligned in a rounded bubble, as typed. */
export const personBubble = <Message>(
  config: Readonly<{ label: string; text: string }>,
  h: HtmlBuilder<Message>,
): Html =>
  h.div(
    [h.Class(className(styles.row))],
    [h.p([h.AriaLabel(config.label), h.Class(className(styles.bubble))], [config.text])],
  );
