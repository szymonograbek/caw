import * as stylex from "@stylexjs/stylex";
import type { Html, HtmlBuilder } from "foldkit/html";
import { className } from "./class-name.ts";
import { color, font, size, space } from "./tokens.stylex.ts";

const styles = stylex.create({
  column: {
    gap: space.xl,
    display: "flex",
    flexDirection: "column",
    minWidth: space.none,
  },
  section: {
    gap: space.md,
    display: "flex",
    flexDirection: "column",
    minWidth: space.none,
  },
  heading: {
    margin: space.none,
    color: color.muted,
    fontSize: font.sizeSm,
    fontWeight: font.weightSemibold,
    lineHeight: font.lineTight,
    overflowWrap: "anywhere",
  },
  row: {
    gap: space.md,
    display: "grid",
    gridTemplateColumns: `repeat(auto-fit, minmax(min(${size.tileMin}, 100%), 1fr))`,
    minWidth: space.none,
  },
});

/** Blocks stacked top to bottom. */
export const boardColumn = <Message>(
  children: ReadonlyArray<Html>,
  h: HtmlBuilder<Message>,
): Html => h.div([h.Class(className(styles.column))], children);

/** A titled group of blocks. */
export const boardSection = <Message>(
  config: Readonly<{ title: string; children: ReadonlyArray<Html> }>,
  h: HtmlBuilder<Message>,
): Html =>
  h.section(
    [h.Class(className(styles.section))],
    [h.h2([h.Class(className(styles.heading))], [config.title]), ...config.children],
  );

/** Blocks side by side in equal columns, wrapping when the space gets narrow. */
export const boardRow = <Message>(children: ReadonlyArray<Html>, h: HtmlBuilder<Message>): Html =>
  h.div([h.Class(className(styles.row))], children);
