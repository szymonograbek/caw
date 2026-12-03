import * as stylex from "@stylexjs/stylex";
import type { Html } from "effect/ui/html";
import { className } from "./className.ts";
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

export const PersonBubble = <M>(
  h: Html.H<M>,
  options: { readonly label: string; readonly text: string },
) =>
  h.div
    .class(className(styles.row))
    .children(
      h.p.attr("aria-label", options.label).class(className(styles.bubble)).children(options.text),
    );
