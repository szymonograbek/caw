import * as stylex from "@stylexjs/stylex";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { className } from "./className.ts";
import { Crow } from "./Crow.ts";
import { breakpoint, color, font, radius, size, space } from "./tokens.stylex.ts";

const styles = stylex.create({
  bar: {
    gap: space.xs,
    paddingInline: space.lg,
    alignItems: "center",
    borderBlockEndColor: color.border,
    borderBlockEndStyle: "solid",
    borderBlockEndWidth: size.hairline,
    display: "flex",
    minHeight: space.huge,
    minWidth: space.none,
  },
  home: {
    borderRadius: radius.md,
    gap: space.sm,
    paddingInline: space.xs,
    textDecoration: "none",
    alignItems: "center",
    color: color.text,
    display: "flex",
    flexShrink: 0,
    marginInlineEnd: { default: space.lg, [breakpoint.narrow]: space.sm },
    outlineColor: { default: null, ":focus-visible": color.focus },
    outlineStyle: { default: null, ":focus-visible": "solid" },
    outlineWidth: { default: null, ":focus-visible": size.focusRing },
    minHeight: size.control,
  },
  wordmark: {
    display: { default: "inline", [breakpoint.narrow]: "none" },
    fontSize: font.sizeLg,
    fontWeight: font.weightSemibold,
  },
  links: {
    gap: space.xxs,
    display: "flex",
    flexShrink: 0,
  },
  link: {
    borderRadius: radius.md,
    paddingInline: space.md,
    textDecoration: "none",
    alignItems: "center",
    backgroundColor: { default: color.transparent, ":hover": color.hover },
    color: { default: color.muted, ":hover": color.text },
    display: "flex",
    fontSize: font.sizeSm,
    fontWeight: font.weightMedium,
    outlineColor: { default: null, ":focus-visible": color.focus },
    outlineStyle: { default: null, ":focus-visible": "solid" },
    outlineWidth: { default: null, ":focus-visible": size.focusRing },
    minHeight: size.control,
  },
  current: {
    backgroundColor: color.hover,
    color: color.text,
  },
  wideOnly: {
    display: { default: "flex", [breakpoint.narrow]: "none" },
  },
  group: {
    gap: space.xs,
    alignItems: "center",
    display: "flex",
    minWidth: space.none,
  },
  end: {
    gap: space.xs,
    alignItems: "center",
    display: "flex",
    justifyContent: "flex-end",
    marginInlineStart: "auto",
    minWidth: space.none,
  },
});

export interface TopNavLink {
  readonly id: string;
  readonly label: string;
  readonly href: string;
  readonly isCurrent: boolean;
  readonly isWideOnly: boolean;
}

export const TopNav = <M, E extends View.Children<M>>(
  h: Html.H<M>,
  options: {
    readonly label: string;
    readonly name: string;
    readonly homeHref: string;
    readonly links: ReadonlyArray<TopNavLink>;
    readonly end: E;
  },
) =>
  h.header.class(className(styles.bar)).children(
    h.a
      .attrs({ href: options.homeHref, "aria-label": options.name })
      .class(className(styles.home))
      .children(
        Crow(h, { ground: "Crimson", size: "Small", isCalling: false }),
        h.span.class(className(styles.wordmark)).children(options.name),
      ),
    h.nav
      .attr("aria-label", options.label)
      .class(className(styles.links))
      .children(
        options.links.map((link) =>
          h.a
            .key(link.id)
            .attrs({ href: link.href, "aria-current": link.isCurrent ? "page" : undefined })
            .class(
              className(
                styles.link,
                link.isCurrent && styles.current,
                link.isWideOnly && styles.wideOnly,
              ),
            )
            .children(link.label),
        ),
      ),
    h.div.class(className(styles.end)).children(options.end),
  );

/** Lays out a component's controls at the bar's end, side by side as the bar's own are. */
export const TopNavGroup = <M, C extends View.Children<M>>(h: Html.H<M>, children: C) =>
  h.div.class(className(styles.group)).children(children);
