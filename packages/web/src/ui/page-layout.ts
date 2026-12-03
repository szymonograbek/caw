import * as stylex from "@stylexjs/stylex";
import type { Html, HtmlBuilder } from "foldkit/html";
import { className } from "./class-name.ts";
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

/** A page that scrolls under its header, its content stacked in the reading column. */
export const scrollingPage = <Message>(
  config: Readonly<{ header: Html; content: ReadonlyArray<Html> }>,
  h: HtmlBuilder<Message>,
): Html =>
  h.div(
    [h.Class(className(styles.page))],
    [
      config.header,
      h.div(
        [h.Class(className(styles.scroller))],
        [h.div([h.Class(className(styles.column))], config.content)],
      ),
    ],
  );

/**
 * A page that scrolls under its header, its content in the reading column with
 * a rail beside it, such as comments. The rail stays in view as the page
 * scrolls and scrolls on its own; on a smaller screen it follows the content.
 */
export const scrollingPageWithRail = <Message>(
  config: Readonly<{
    header: Html;
    content: ReadonlyArray<Html>;
    rail: Html;
    railLabel: string;
  }>,
  h: HtmlBuilder<Message>,
): Html =>
  h.div(
    [h.Class(className(styles.page))],
    [
      config.header,
      h.div(
        [h.Class(className(styles.scroller))],
        [
          h.div(
            [h.Class(className(styles.withRail))],
            [
              h.div([h.Class(className(styles.column, styles.railColumn))], config.content),
              h.aside(
                [h.AriaLabel(config.railLabel), h.Class(className(styles.rail))],
                [config.rail],
              ),
            ],
          ),
        ],
      ),
    ],
  );

/**
 * A page with no bar of its own, such as Home: its title set large at the top
 * of the reading column, then its content, all scrolling together.
 */
export const openPage = <Message>(
  config: Readonly<{ title: string; content: ReadonlyArray<Html> }>,
  h: HtmlBuilder<Message>,
): Html =>
  h.div(
    [h.Class(className(styles.page))],
    [
      h.div(
        [h.Class(className(styles.scroller))],
        [
          h.div(
            [h.Class(className(styles.column, styles.open))],
            [h.h1([h.Class(className(styles.title))], [config.title]), ...config.content],
          ),
        ],
      ),
    ],
  );
