import * as stylex from "@stylexjs/stylex";
import type { Html } from "effect/ui/html";
import { className } from "./className.ts";
import { color, font, space } from "./tokens.stylex.ts";

const styles = stylex.create({
  hint: {
    margin: space.none,
    color: color.faint,
    fontSize: font.sizeMd,
    lineHeight: font.lineBody,
  },
});

export const HintText = <M>(h: Html.H<M>, options: { readonly text: string }) =>
  h.p.class(className(styles.hint)).children(options.text);
