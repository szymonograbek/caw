import * as stylex from "@stylexjs/stylex";
import type { Html } from "effect/ui/html";
import { className } from "./className.ts";
import { color, font, space } from "./tokens.stylex.ts";

const styles = stylex.create({
  text: {
    margin: space.none,
    color: color.faint,
    flexShrink: 0,
    fontSize: font.sizeXs,
    whiteSpace: "nowrap",
  },
  problem: {
    color: color.danger,
  },
});

export type StatusTone = "Quiet" | "Problem";

export const StatusText = <M>(
  h: Html.H<M>,
  options: { readonly text: string; readonly tone: StatusTone },
) =>
  h.p
    .attrs({ role: "status" })
    .class(className(styles.text, options.tone === "Problem" && styles.problem))
    .children(options.text);
