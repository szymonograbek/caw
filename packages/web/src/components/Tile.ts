import * as stylex from "@stylexjs/stylex";
import { Option } from "effect";
import type { Html } from "effect/ui/html";
import { className } from "./className.ts";
import { Icon } from "./Icon.ts";
import { color, font, radius, size, space } from "./tokens.stylex.ts";

const styles = stylex.create({
  tile: {
    gap: space.xxs,
    boxSizing: "border-box",
    display: "flex",
    flexDirection: "column",
    minWidth: space.none,
  },
  label: {
    margin: space.none,
    color: color.muted,
    fontSize: font.sizeSm,
    lineHeight: font.lineTight,
    overflowWrap: "anywhere",
  },
  value: {
    margin: space.none,
    color: color.text,
    fontSize: font.sizeXxl,
    fontVariantNumeric: "tabular-nums",
    fontWeight: font.weightBold,
    lineHeight: font.lineTight,
    overflowWrap: "anywhere",
  },
  hint: {
    margin: space.none,
    color: color.faint,
    fontSize: font.sizeSm,
    lineHeight: font.lineTight,
    overflowWrap: "anywhere",
  },
  list: {
    margin: space.none,
    gap: space.xs,
    display: "flex",
    flexDirection: "column",
    fontSize: font.sizeMd,
    lineHeight: font.lineBody,
    overflowWrap: "anywhere",
    paddingInlineStart: space.lg,
  },
  link: {
    borderRadius: radius.md,
    gap: space.md,
    marginInline: `calc(-1 * ${space.lg})`,
    paddingBlock: space.md,
    paddingInline: space.lg,
    textDecoration: "none",
    alignItems: "center",
    backgroundColor: { default: color.transparent, ":hover": color.hover },
    color: color.text,
    flexDirection: "row",
    fontSize: font.sizeMd,
    fontWeight: font.weightSemibold,
    outlineColor: { default: null, ":focus-visible": color.focus },
    outlineStyle: { default: null, ":focus-visible": "solid" },
    outlineWidth: { default: null, ":focus-visible": size.focusRing },
  },
  linkLabel: {
    overflowWrap: "anywhere",
  },
  linkIcon: {
    color: color.muted,
    display: "flex",
  },
});

export const MetricTile = <M>(
  h: Html.H<M>,
  options: {
    readonly label: string;
    readonly value: string;
    readonly maybeHint: Option.Option<string>;
  },
) =>
  h.div.class(className(styles.tile)).children(
    h.p.class(className(styles.label)).children(options.label),
    h.p.class(className(styles.value)).children(options.value),
    Option.match(options.maybeHint, {
      onNone: () => null,
      onSome: (hint) => h.p.class(className(styles.hint)).children(hint),
    }),
  );

export const ListTile = <M>(
  h: Html.H<M>,
  options: {
    readonly title: string;
    readonly items: ReadonlyArray<{ readonly id: string; readonly text: string }>;
  },
) =>
  h.div
    .class(className(styles.tile))
    .children(
      h.h3.class(className(styles.label)).children(options.title),
      h.ul
        .class(className(styles.list))
        .children(options.items.map((item) => h.li.key(item.id).children(item.text))),
    );

export const LinkTile = <M>(
  h: Html.H<M>,
  options: { readonly label: string; readonly href: string },
) =>
  h.a
    .attr("href", options.href)
    .class(className(styles.tile, styles.link))
    .children(
      h.span.class(className(styles.linkIcon)).children(Icon(h, { name: "page", size: "Regular" })),
      h.span.class(className(styles.linkLabel)).children(options.label),
    );

export const ContentTile = <M>(h: Html.H<M>) => h.div.class(className(styles.tile));
