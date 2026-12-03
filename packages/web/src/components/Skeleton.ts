import * as stylex from "@stylexjs/stylex";
import type { Html } from "effect/ui/html";
import { className } from "./className.ts";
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

const status = <M>(h: Html.H<M>, label: string) =>
  h.div.attrs({ role: "status", "aria-label": label, "aria-busy": "true" });

export const Skeleton = <M>(
  h: Html.H<M>,
  options: { readonly label: string; readonly rows: number },
) =>
  status(h, options.label)
    .class(className(styles.rows))
    .children(Array.from({ length: options.rows }, () => h.div.class(className(styles.row))));

export const GraceSkeleton = <M>(
  h: Html.H<M>,
  options: { readonly label: string; readonly rows: number },
) =>
  status(h, options.label)
    .class(className(styles.rows, styles.afterGrace))
    .children(Array.from({ length: options.rows }, () => h.div.class(className(styles.row))));

export const PageSkeleton = <M>(h: Html.H<M>, options: { readonly label: string }) =>
  status(h, options.label).class(className(styles.block, styles.afterGrace));

export const BoardSkeleton = <M>(
  h: Html.H<M>,
  options: { readonly label: string; readonly tiles: number },
) =>
  status(h, options.label)
    .class(className(styles.board, styles.afterGrace))
    .children(
      h.div
        .class(className(styles.tiles))
        .children(Array.from({ length: options.tiles }, () => h.div.class(className(styles.tile)))),
      h.div.class(className(styles.block)),
    );
