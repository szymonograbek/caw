import * as stylex from "@stylexjs/stylex";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { className } from "./className.ts";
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

export const BoardColumn = <M>(h: Html.H<M>) => h.div.class(className(styles.column));

export type BoardEmphasis = "Quiet" | "Lead";

export const BoardSection = <M, C extends View.Children<M>>(
  h: Html.H<M>,
  options: { readonly title: string; readonly emphasis: BoardEmphasis; readonly children: C },
) => {
  const isLead = options.emphasis === "Lead";

  return h.section
    .class(className(styles.section, isLead && styles.lead))
    .children(
      h.h2.class(className(styles.heading, isLead && styles.leadHeading)).children(options.title),
      options.children,
    );
};

export const BoardRow = <M>(h: Html.H<M>) => h.div.class(className(styles.row));
