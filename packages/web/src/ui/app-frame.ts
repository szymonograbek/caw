import * as stylex from "@stylexjs/stylex";
import { Option } from "effect";
import type { Html, HtmlBuilder } from "foldkit/html";
import { className } from "./class-name.ts";
import { breakpoint, color, font, layer, motion, shadow, size, space } from "./tokens.stylex.ts";

const enter = stylex.keyframes({
  from: { opacity: 0, transform: "translateX(24px)" },
  to: { opacity: 1, transform: "none" },
});

const styles = stylex.create({
  frame: {
    inset: space.none,
    overflow: "hidden",
    backgroundColor: color.page,
    color: color.text,
    display: "grid",
    fontFamily: font.sans,
    gridTemplateRows: "auto minmax(0, 1fr)",
    // The frame covers the viewport itself, so the body's default margin and background never show.
    position: "fixed",
  },
  body: {
    display: "grid",
    gridTemplateColumns: "minmax(0, 1fr)",
    minHeight: space.none,
  },
  withSheet: {
    gridTemplateColumns: {
      default: `minmax(0, 1fr) ${size.chatPanel}`,
      [breakpoint.narrow]: "minmax(0, 1fr)",
    },
  },
  main: {
    display: "flex",
    flexDirection: "column",
    minHeight: space.none,
    minWidth: space.none,
  },
  sheet: {
    insetBlock: { default: null, [breakpoint.narrow]: space.none },
    insetInline: { default: null, [breakpoint.narrow]: space.none },
    animationDuration: { default: motion.sheet, "@media (prefers-reduced-motion: reduce)": "0s" },
    animationName: enter,
    animationTimingFunction: motion.ease,
    backgroundColor: color.sheet,
    boxShadow: { default: shadow.sheet, [breakpoint.narrow]: shadow.none },
    display: "flex",
    flexDirection: "column",
    position: { default: "relative", [breakpoint.narrow]: "fixed" },
    zIndex: layer.sheet,
    minHeight: space.none,
    minWidth: space.none,
  },
});

/**
 * The page frame: the navigation across the top, the page under it, and an
 * optional sheet such as a chat. On a wide screen the sheet sits beside the
 * page, so both stay in view; on a narrow one it covers the screen.
 */
export const appFrame = <Message>(
  config: Readonly<{
    nav: Html;
    main: Html;
    maybeSheet: Option.Option<Readonly<{ label: string; content: Html }>>;
  }>,
  h: HtmlBuilder<Message>,
): Html =>
  h.div(
    [h.Class(className(styles.frame))],
    [
      config.nav,
      h.div(
        [h.Class(className(styles.body, Option.isSome(config.maybeSheet) && styles.withSheet))],
        [
          h.main([h.Class(className(styles.main))], [config.main]),
          ...Option.match(config.maybeSheet, {
            onNone: () => [],
            onSome: (sheet) => [
              h.aside(
                [h.AriaLabel(sheet.label), h.Class(className(styles.sheet))],
                [sheet.content],
              ),
            ],
          }),
        ],
      ),
    ],
  );
