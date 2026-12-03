import * as stylex from "@stylexjs/stylex";
import { Option } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { className } from "./className.ts";
import {
  breakpoint,
  color,
  font,
  layer,
  mainArea,
  motion,
  shadow,
  size,
  space,
} from "./tokens.stylex.ts";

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
    containerName: mainArea.container,
    containerType: "inline-size",
    display: "flex",
    flexDirection: "column",
    // The containing block of a stacked comment rail's sheet, which floats over the main area.
    position: "relative",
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

export const AppFrame = <
  M,
  N extends View.Input<M, unknown>,
  Main extends View.Input<M, unknown>,
  Sheet extends View.Input<M, unknown>,
>(
  h: Html.H<M>,
  options: {
    readonly nav: N;
    readonly main: Main;
    readonly maybeSheet: Option.Option<{ readonly label: string; readonly content: Sheet }>;
  },
) =>
  h.div.class(className(styles.frame)).children(
    options.nav,
    h.div
      .class(className(styles.body, Option.isSome(options.maybeSheet) && styles.withSheet))
      .children(
        h.main.class(className(styles.main)).children(options.main),
        Option.match(options.maybeSheet, {
          onNone: () => null,
          onSome: (sheet) =>
            h.aside
              .attr("aria-label", sheet.label)
              .class(className(styles.sheet))
              .children(sheet.content),
        }),
      ),
  );
