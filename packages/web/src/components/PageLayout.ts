import * as stylex from "@stylexjs/stylex";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { className } from "./className.ts";
import { color, font, layer, mainArea, size, space } from "./tokens.stylex.ts";

const styles = stylex.create({
  page: {
    display: "flex",
    flexDirection: "column",
    flexGrow: 1,
    minHeight: space.none,
  },
  scroller: {
    flexGrow: 1,
    overflowY: "auto",
  },
  column: {
    gap: space.xl,
    marginInline: "auto",
    paddingBlock: `${space.sm} ${space.xxxl}`,
    paddingInline: space.lg,
    boxSizing: "border-box",
    display: "flex",
    flexDirection: "column",
    maxWidth: size.readingColumn,
    width: size.full,
  },
  withRail: {
    paddingBlock: `${space.sm} ${space.xxxl}`,
    paddingInline: space.lg,
    boxSizing: "border-box",
    columnGap: space.xl,
    display: { default: "grid", [mainArea.stacked]: "block" },
    gridTemplateColumns: `minmax(0, 1fr) minmax(0, ${size.readingColumn}) minmax(${size.commentRail}, 1fr)`,
    width: size.full,
  },
  railColumn: {
    gridColumn: "2",
    paddingBlock: space.none,
    paddingInline: space.none,
  },
  rail: {
    gridColumn: "3",
    alignSelf: "start",
    position: "sticky",
    maxHeight: `calc(${size.viewportHeight} - ${space.huge} - ${space.lg})`,
    minWidth: space.none,
    overflowY: "auto",
    top: space.sm,
    width: size.commentRail,
  },
  railHiddenWhenStacked: {
    display: { default: null, [mainArea.stacked]: "none" },
  },
  railSheetWhenStacked: {
    insetInline: { default: null, [mainArea.stacked]: space.sm },
    // `absolute` against `<main>`, not `fixed`, so the sheet floats over the main area and never
    // over the chat sheet beside it. The scroller does not clip it: its containing block is `<main>`.
    position: { default: "sticky", [mainArea.stacked]: "absolute" },
    zIndex: { default: null, [mainArea.stacked]: layer.sheet },
    bottom: { default: null, [mainArea.stacked]: space.sm },
    maxHeight: {
      default: `calc(${size.viewportHeight} - ${space.huge} - ${space.lg})`,
      [mainArea.stacked]: size.bottomSheet,
    },
    top: { default: space.sm, [mainArea.stacked]: "auto" },
    width: { default: size.commentRail, [mainArea.stacked]: "auto" },
  },
  open: {
    paddingBlock: `${space.xxxl} ${space.huge}`,
  },
  titleRow: {
    gap: space.md,
    // Top-aligned, so a notice that appears under an action grows the row without moving the title.
    alignItems: "flex-start",
    display: "flex",
    flexWrap: "wrap",
    justifyContent: "space-between",
  },
  title: {
    margin: space.none,
    color: color.text,
    fontSize: { default: font.sizeDisplay, [mainArea.narrow]: font.sizeXxl },
    fontWeight: font.weightBold,
    letterSpacing: font.trackingDisplay,
    lineHeight: font.lineDisplay,
    overflowWrap: "anywhere",
    textWrap: "balance",
    minWidth: space.none,
  },
  bar: {
    gap: space.md,
    alignItems: "center",
    display: "flex",
    justifyContent: "space-between",
    minHeight: size.control,
  },
  barStart: {
    flexGrow: 1,
    minWidth: space.none,
  },
  barEnd: {
    gap: space.sm,
    alignItems: "center",
    display: "flex",
    justifyContent: "flex-end",
    // It may shrink, so a long status inside it truncates instead of pushing the tools off the row.
    minWidth: space.none,
  },
});

/**
 * How the rail shows when the main area is too narrow for it beside the text, as with the chat
 * sheet open: `Hidden` leaves it out, and `Sheet` floats it over the bottom of the main area.
 */
export type RailWhenStacked = "Hidden" | "Sheet";

/**
 * A reading column with a side rail for notes about it, such as comments. Wherever the main area
 * fits both, the rail's column is always reserved, so the text never moves when the rail fills
 * or empties. Narrower, the column stays centered and the rail takes its `railWhenStacked` form.
 */
export const ScrollingPageWithRail = <
  M,
  C extends View.Children<M>,
  Rail extends View.Input<M, unknown>,
>(
  h: Html.H<M>,
  options: {
    readonly content: C;
    readonly rail: Rail;
    readonly railLabel: string;
    readonly railWhenStacked: RailWhenStacked;
  },
) =>
  h.div.class(className(styles.page)).children(
    h.div.class(className(styles.scroller)).children(
      h.div.class(className(styles.withRail)).children(
        h.div.class(className(styles.column, styles.railColumn)).children(options.content),
        h.aside
          .attr("aria-label", options.railLabel)
          .class(
            className(
              styles.rail,
              options.railWhenStacked === "Sheet"
                ? styles.railSheetWhenStacked
                : styles.railHiddenWhenStacked,
            ),
          )
          .children(options.rail),
      ),
    ),
  );

/** The row above a column's text: where the page sits on the left, its tools on the right. */
export const ColumnBar = <M, S extends View.Input<M, unknown>, E extends View.Children<M>>(
  h: Html.H<M>,
  options: { readonly start: S; readonly end: E },
) =>
  h.div
    .class(className(styles.bar))
    .children(
      h.div.class(className(styles.barStart)).children(options.start),
      h.div.class(className(styles.barEnd)).children(options.end),
    );

export const OpenPage = <M, A extends View.Children<M>, C extends View.Children<M>>(
  h: Html.H<M>,
  options: { readonly title: string; readonly actions: A; readonly content: C },
) =>
  h.div
    .class(className(styles.page))
    .children(
      h.div
        .class(className(styles.scroller))
        .children(
          h.div
            .class(className(styles.column, styles.open))
            .children(
              h.div
                .class(className(styles.titleRow))
                .children(
                  h.h1.class(className(styles.title)).children(options.title),
                  options.actions,
                ),
              options.content,
            ),
        ),
    );
