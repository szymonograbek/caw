import * as stylex from "@stylexjs/stylex";
import type { Html } from "effect/ui/html";
import { className } from "./className.ts";
import { color, font, space } from "./tokens.stylex.ts";

const styles = stylex.create({
  details: {
    color: color.faint,
    fontSize: font.sizeXs,
    lineHeight: font.lineBody,
  },
  summary: {
    cursor: "pointer",
  },
  list: {
    margin: space.none,
    overflowWrap: "anywhere",
    paddingInlineStart: space.lg,
  },
});

export const FinePrint = <M>(
  h: Html.H<M>,
  options: {
    readonly summary: string;
    readonly items: ReadonlyArray<{ readonly id: string; readonly text: string }>;
  },
) =>
  h.details
    .class(className(styles.details))
    .children(
      h.summary.class(className(styles.summary)).children(options.summary),
      h.ul
        .class(className(styles.list))
        .children(options.items.map((item) => h.li.key(item.id).children(item.text))),
    );
