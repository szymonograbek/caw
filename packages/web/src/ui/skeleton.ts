import * as stylex from "@stylexjs/stylex";
import type { Html, HtmlBuilder } from "foldkit/html";
import { className } from "./class-name.ts";
import { color, motion, radius, size, space } from "./tokens.stylex.ts";

const appear = stylex.keyframes({
  from: { opacity: 0 },
  to: { opacity: 1 },
});

const styles = stylex.create({
  rows: {
    gap: space.sm,
    display: "flex",
    flexDirection: "column",
  },
  row: {
    borderRadius: radius.md,
    backgroundColor: color.hover,
    height: size.control,
  },
  // Hidden for the grace, so a load that finishes within it never flashes a placeholder.
  afterGrace: {
    animationDelay: motion.grace,
    animationDuration: motion.fast,
    animationFillMode: "backwards",
    animationName: appear,
  },
  board: {
    gap: space.xl,
    display: "flex",
    flexDirection: "column",
  },
  tiles: {
    gap: space.md,
    display: "grid",
    gridTemplateColumns: `repeat(auto-fit, minmax(min(${size.tileMin}, 100%), 1fr))`,
  },
  tile: {
    borderRadius: radius.lg,
    backgroundColor: color.hover,
    minHeight: size.tileMinHeight,
  },
  block: {
    borderRadius: radius.lg,
    backgroundColor: color.hover,
    height: size.editorMinHeight,
  },
});

/** Placeholder rows the height of the content they stand for, so nothing moves when it arrives. */
export const skeleton = <Message>(
  config: Readonly<{ label: string; rows: number }>,
  h: HtmlBuilder<Message>,
): Html =>
  h.div(
    [
      h.Role("status"),
      h.AriaLabel(config.label),
      h.AriaBusy(true),
      h.Class(className(styles.rows)),
    ],
    Array.from({ length: config.rows }, () => h.div([h.Class(className(styles.row))])),
  );

/** One tall block for a page's content, shown only once the load outlasts the grace. */
export const pageSkeleton = <Message>(
  config: Readonly<{ label: string }>,
  h: HtmlBuilder<Message>,
): Html =>
  h.div([
    h.Role("status"),
    h.AriaLabel(config.label),
    h.AriaBusy(true),
    h.Class(className(styles.block, styles.afterGrace)),
  ]);

/** A row of tiles over a tall block, the shape of a Dashboard, shown only once the load outlasts the grace. */
export const boardSkeleton = <Message>(
  config: Readonly<{ label: string; tiles: number }>,
  h: HtmlBuilder<Message>,
): Html =>
  h.div(
    [
      h.Role("status"),
      h.AriaLabel(config.label),
      h.AriaBusy(true),
      h.Class(className(styles.board, styles.afterGrace)),
    ],
    [
      h.div(
        [h.Class(className(styles.tiles))],
        Array.from({ length: config.tiles }, () => h.div([h.Class(className(styles.tile))])),
      ),
      h.div([h.Class(className(styles.block))]),
    ],
  );
