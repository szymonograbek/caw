import * as stylex from "@stylexjs/stylex";
import { Option } from "effect";
import type { Html } from "effect/ui/html";
import { className } from "./className.ts";
import type { CrowGround } from "./Crow.ts";
import { Crow } from "./Crow.ts";
import { breakpoint, color, font, radius, size, space } from "./tokens.stylex.ts";

const styles = stylex.create({
  link: {
    borderRadius: radius.md,
    gap: space.sm,
    paddingInline: space.sm,
    textDecoration: "none",
    alignItems: "center",
    color: { default: color.faint, ":hover": color.text },
    display: "flex",
    fontSize: font.sizeXs,
    outlineColor: { default: null, ":focus-visible": color.focus },
    outlineStyle: { default: null, ":focus-visible": "solid" },
    outlineWidth: { default: null, ":focus-visible": size.focusRing },
    whiteSpace: "nowrap",
    maxWidth: size.menu,
    minHeight: size.control,
    minWidth: space.none,
  },
  faces: {
    alignItems: "center",
    display: "flex",
    flexShrink: 0,
  },
  face: {
    borderRadius: radius.sm,
    overflow: "hidden",
    display: "flex",
    flexShrink: 0,
  },
  stacked: {
    boxShadow: `0 0 0 ${size.focusRing} ${color.page}`,
    marginInlineStart: { default: size.crowOverlap, ":first-child": space.none },
  },
  text: {
    overflow: "hidden",
    // A narrow bar has room for the crows and the short text only; the link's label still says it all.
    display: { default: null, [breakpoint.narrow]: "none" },
    textOverflow: "ellipsis",
    minWidth: space.none,
  },
  short: {
    color: color.muted,
    display: { default: "none", [breakpoint.narrow]: "inline" },
    flexShrink: 0,
    fontVariantNumeric: "tabular-nums",
  },
});

/** The most crows the link stacks; its text and label count the rest. */
const shownFaces = 3;

/**
 * A quiet link to where agents are at work: their crows, then a line that truncates on wide
 * screens and gives way to a short text, if any, on narrow ones.
 */
export const WorkLink = <M>(
  h: Html.H<M>,
  options: {
    readonly href: string;
    /** The full sentence, for assistive technology and the tooltip. */
    readonly label: string;
    readonly text: string;
    /** What a narrow bar shows after the crows instead of the text. */
    readonly maybeShort: Option.Option<string>;
    readonly grounds: readonly [CrowGround, ...ReadonlyArray<CrowGround>];
  },
) =>
  h.a
    .attrs({ href: options.href, "aria-label": options.label, title: options.label })
    .class(className(styles.link))
    .children(
      h.span.class(className(styles.faces)).children(
        options.grounds.slice(0, shownFaces).map((ground, index) =>
          h.span
            .key(String(index))
            .class(className(styles.face, options.grounds.length > 1 && styles.stacked))
            .children(Crow(h, { ground, size: "Tiny", isCalling: true })),
        ),
      ),
      h.span.class(className(styles.text)).children(options.text),
      Option.match(options.maybeShort, {
        onNone: () => null,
        onSome: (short) => h.span.class(className(styles.short)).children(short),
      }),
    );
