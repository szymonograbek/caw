import * as stylex from "@stylexjs/stylex";
import type { Html } from "effect/ui/html";
import { className } from "./className.ts";
import { color, font, radius, size, space } from "./tokens.stylex.ts";

const styles = stylex.create({
  status: {
    margin: space.none,
    gap: space.xs,
    alignItems: "center",
    color: color.muted,
    display: "flex",
    fontSize: font.sizeXs,
    minWidth: space.none,
  },
  dot: {
    borderRadius: radius.full,
    backgroundColor: color.accent,
    flexShrink: 0,
    height: size.dot,
    width: size.dot,
  },
  text: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
});

/** A short line about work going on right now, after a live dot. It shrinks to an ellipsis, with the whole line in its tooltip. */
export const LiveStatus = <M>(h: Html.H<M>, options: { readonly text: string }) =>
  h.p
    .attrs({ role: "status", title: options.text })
    .class(className(styles.status))
    .children(
      h.span.class(className(styles.dot)),
      h.span.class(className(styles.text)).children(options.text),
    );
