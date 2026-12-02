import * as stylex from "@stylexjs/stylex";
import type { Html, HtmlBuilder } from "foldkit/html";
import { className } from "./class-name.ts";
import { color, radius, size, space } from "./tokens.stylex.ts";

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
