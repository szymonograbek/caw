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
  face: {
    borderRadius: radius.sm,
    overflow: "hidden",
    display: "flex",
    flexShrink: 0,
  },
  text: {
    overflow: "hidden",
    // A narrow bar has room for the crow and the count only; the link's label still names the Page.
    display: { default: null, [breakpoint.narrow]: "none" },
    textOverflow: "ellipsis",
    minWidth: space.none,
  },
  more: {
    color: color.muted,
    flexShrink: 0,
    fontVariantNumeric: "tabular-nums",
  },
});

/** A quiet link to where an agent is working: its crow, a short line on wide screens, and a count of the others. */
export const WorkLink = <M>(
  h: Html.H<M>,
  options: {
    readonly href: string;
    /** The full sentence, for assistive technology and the tooltip. */
    readonly label: string;
    readonly text: string;
    readonly ground: CrowGround;
    readonly maybeMore: Option.Option<string>;
  },
) =>
  h.a
    .attrs({ href: options.href, "aria-label": options.label, title: options.label })
    .class(className(styles.link))
    .children(
      h.span
        .class(className(styles.face))
        .children(Crow(h, { ground: options.ground, size: "Tiny", isCalling: true })),
      h.span.class(className(styles.text)).children(options.text),
      Option.match(options.maybeMore, {
        onNone: () => null,
        onSome: (more) => h.span.class(className(styles.more)).children(more),
      }),
    );
