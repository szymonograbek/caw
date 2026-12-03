import * as stylex from "@stylexjs/stylex";
import { Option } from "effect";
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

/**
 * A short line about work going on right now, after a live dot. It shrinks to an ellipsis, with
 * the whole line in its tooltip. With no work it stays as an empty live region, so assistive
 * technology announces the line when work starts.
 */
export const LiveStatus = <M>(
  h: Html.H<M>,
  options: { readonly maybeText: Option.Option<string> },
) =>
  Option.match(options.maybeText, {
    onNone: () => h.p.attrs({ role: "status" }).class(className(styles.status)),
    onSome: (text) =>
      h.p
        .attrs({ role: "status", title: text })
        .class(className(styles.status))
        .children(
          h.span.class(className(styles.dot)),
          h.span.class(className(styles.text)).children(text),
        ),
  });
