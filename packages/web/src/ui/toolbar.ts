import * as stylex from "@stylexjs/stylex";
import type { Html, HtmlBuilder } from "foldkit/html";
import { className } from "./class-name.ts";
import { space } from "./tokens.stylex.ts";

const styles = stylex.create({
  toolbar: {
    gap: space.sm,
    alignItems: "center",
    display: "flex",
    flexWrap: "wrap",
    justifyContent: "space-between",
  },
});

/** Controls in a row, spread to the row's ends and wrapping when they do not fit. */
export const toolbar = <Message>(children: ReadonlyArray<Html>, h: HtmlBuilder<Message>): Html =>
  h.div([h.Class(className(styles.toolbar))], children);
