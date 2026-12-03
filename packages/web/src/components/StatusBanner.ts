import * as stylex from "@stylexjs/stylex";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { className } from "./className.ts";
import { color, font, radius, size, space } from "./tokens.stylex.ts";

const styles = stylex.create({
  banner: {
    borderColor: color.border,
    borderRadius: radius.lg,
    borderStyle: "solid",
    borderWidth: size.hairline,
    gap: space.md,
    paddingBlock: space.sm,
    paddingInline: space.md,
    alignItems: "center",
    backgroundColor: color.sheet,
    color: color.text,
    display: "flex",
    fontSize: font.sizeSm,
  },
  text: {
    margin: space.none,
    overflowWrap: "anywhere",
    minWidth: space.none,
  },
});

export const StatusBanner = <M, F extends View.Input<M, unknown>>(
  h: Html.H<M>,
  options: { readonly text: string; readonly face: F },
) =>
  h.div
    .attrs({ role: "status" })
    .class(className(styles.banner))
    .children(options.face, h.p.class(className(styles.text)).children(options.text));
