import * as stylex from "@stylexjs/stylex";
import type { Html, HtmlBuilder } from "foldkit/html";
import { className } from "./class-name.ts";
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

/** A short status for the page's top bar, such as whether its changes are saved. */
export const statusText = <Message>(
  config: Readonly<{ text: string; tone: StatusTone }>,
  h: HtmlBuilder<Message>,
): Html =>
  h.p(
    [
      h.Role("status"),
      h.Class(className(styles.text, config.tone === "Problem" && styles.problem)),
    ],
    [config.text],
  );
