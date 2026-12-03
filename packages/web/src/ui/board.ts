import * as stylex from "@stylexjs/stylex";
import type { Html, HtmlBuilder } from "foldkit/html";
import { className } from "./class-name.ts";
import { color, font, space } from "./tokens.stylex.ts";

const styles = stylex.create({
  column: {
    gap: space.xxl,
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
    columnGap: space.xxxl,
    display: "flex",
    flexWrap: "wrap",
    rowGap: space.lg,
    minWidth: space.none,
  },
  lead: {
    gap: space.lg,
  },
  leadHeading: {
    color: color.text,
    fontSize: font.sizeLg,
  },
});

/** Blocks stacked top to bottom. */
export const boardColumn = <Message>(
  children: ReadonlyArray<Html>,
  h: HtmlBuilder<Message>,
): Html => h.div([h.Class(className(styles.column))], children);

/**
 * A titled group of blocks. `Quiet` titles a group beside the main content,
 * such as comments; `Lead` titles one of a page's own sections.
 */
export const boardSection = <Message>(
  config: Readonly<{
    title: string;
    children: ReadonlyArray<Html>;
    emphasis?: "Quiet" | "Lead";
  }>,
  h: HtmlBuilder<Message>,
): Html => {
  const isLead = config.emphasis === "Lead";

  return h.section(
    [h.Class(className(styles.section, isLead && styles.lead))],
    [
      h.h2([h.Class(className(styles.heading, isLead && styles.leadHeading))], [config.title]),
      ...config.children,
    ],
  );
};

/** Blocks side by side, wrapping when the space gets narrow. */
export const boardRow = <Message>(children: ReadonlyArray<Html>, h: HtmlBuilder<Message>): Html =>
  h.div([h.Class(className(styles.row))], children);
