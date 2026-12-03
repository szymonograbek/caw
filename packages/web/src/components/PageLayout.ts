import * as stylex from "@stylexjs/stylex";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { className } from "./className.ts";
import { breakpoint, color, font, size, space } from "./tokens.stylex.ts";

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
    marginInline: "auto",
    paddingBlock: `${space.sm} ${space.xxxl}`,
    paddingInline: space.lg,
    boxSizing: "border-box",
    columnGap: space.xxl,
    display: { default: "grid", [breakpoint.stacked]: "flex" },
    flexDirection: "column",
    gridTemplateColumns: `minmax(0, ${size.readingColumn}) ${size.commentRail}`,
    justifyContent: "center",
    rowGap: space.xl,
    maxWidth: { default: null, [breakpoint.stacked]: size.readingColumn },
    width: size.full,
  },
  railColumn: {
    paddingBlock: space.none,
    paddingInline: space.none,
  },
  rail: {
    alignSelf: "start",
    position: { default: "sticky", [breakpoint.stacked]: "static" },
    maxHeight: {
      default: `calc(${size.viewportHeight} - ${space.huge} - ${space.lg})`,
      [breakpoint.stacked]: "none",
    },
    minWidth: space.none,
    overflowY: { default: "auto", [breakpoint.stacked]: "visible" },
    top: space.sm,
  },
  open: {
    paddingBlock: `${space.xxxl} ${space.huge}`,
  },
  title: {
    margin: space.none,
    color: color.text,
    fontSize: { default: font.sizeDisplay, [breakpoint.narrow]: font.sizeXxl },
    fontWeight: font.weightBold,
    letterSpacing: font.trackingDisplay,
    lineHeight: font.lineDisplay,
    overflowWrap: "anywhere",
    textWrap: "balance",
  },
});

export const ScrollingPage = <M, H extends View.Input<M, unknown>, C extends View.Children<M>>(
  h: Html.H<M>,
  options: { readonly header: H; readonly content: C },
) =>
  h.div
    .class(className(styles.page))
    .children(
      options.header,
      h.div
        .class(className(styles.scroller))
        .children(h.div.class(className(styles.column)).children(options.content)),
    );

export const ScrollingPageWithRail = <
  M,
  H extends View.Input<M, unknown>,
  C extends View.Children<M>,
  Rail extends View.Input<M, unknown>,
>(
  h: Html.H<M>,
  options: {
    readonly header: H;
    readonly content: C;
    readonly rail: Rail;
    readonly railLabel: string;
  },
) =>
  h.div
    .class(className(styles.page))
    .children(
      options.header,
      h.div
        .class(className(styles.scroller))
        .children(
          h.div
            .class(className(styles.withRail))
            .children(
              h.div.class(className(styles.column, styles.railColumn)).children(options.content),
              h.aside
                .attr("aria-label", options.railLabel)
                .class(className(styles.rail))
                .children(options.rail),
            ),
        ),
    );

export const OpenPage = <M, C extends View.Children<M>>(
  h: Html.H<M>,
  options: { readonly title: string; readonly content: C },
) =>
  h.div
    .class(className(styles.page))
    .children(
      h.div
        .class(className(styles.scroller))
        .children(
          h.div
            .class(className(styles.column, styles.open))
            .children(h.h1.class(className(styles.title)).children(options.title), options.content),
        ),
    );
