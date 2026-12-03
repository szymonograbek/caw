import * as stylex from "@stylexjs/stylex";
import type { Html } from "effect/ui/html";
import { className } from "./className.ts";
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

export const Toolbar = <M>(h: Html.H<M>) => h.div.class(className(styles.toolbar));
