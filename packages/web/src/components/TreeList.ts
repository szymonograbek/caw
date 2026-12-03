import * as stylex from "@stylexjs/stylex";
import { Option } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { className } from "./className.ts";
import { Icon } from "./Icon.ts";
import { color, font, radius, size, space } from "./tokens.stylex.ts";

const styles = stylex.create({
  list: {
    margin: space.none,
    padding: space.none,
    gap: space.xxs,
    listStyle: "none",
    display: "flex",
    flexDirection: "column",
  },
  nested: {
    borderColor: color.border,
    borderInlineStartStyle: "solid",
    borderInlineStartWidth: size.hairline,
    marginInlineStart: space.lg,
    paddingInlineStart: space.sm,
  },
  link: {
    borderRadius: radius.md,
    gap: space.md,
    paddingBlock: space.sm,
    paddingInline: space.sm,
    textDecoration: "none",
    alignItems: "center",
    backgroundColor: { default: color.transparent, ":hover": color.hover },
    color: color.text,
    display: "flex",
    fontSize: font.sizeMd,
    lineHeight: font.lineTight,
    outlineColor: { default: null, ":focus-visible": color.focus },
    outlineStyle: { default: null, ":focus-visible": "solid" },
    outlineWidth: { default: null, ":focus-visible": size.focusRing },
  },
  label: {
    flexGrow: 1,
    overflowWrap: "anywhere",
    minWidth: space.none,
  },
  status: {
    gap: space.xs,
    alignItems: "center",
    color: color.muted,
    display: "flex",
    flexShrink: 0,
    fontSize: font.sizeXs,
    maxWidth: "50%",
  },
  statusText: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  dot: {
    borderRadius: radius.full,
    backgroundColor: color.accent,
    flexShrink: 0,
    height: size.dot,
    width: size.dot,
  },
  icon: {
    color: color.faint,
    display: "flex",
  },
});

export interface TreeItem {
  readonly id: string;
  readonly label: string;
  readonly href: string;
  readonly maybeStatus: Option.Option<string>;
  readonly children: ReadonlyArray<TreeItem>;
}

const TreeRow = <M>(h: Html.H<M>, item: TreeItem): View.Content<M> =>
  h.li.key(item.id).children(
    h.a
      .attr("href", item.href)
      .class(className(styles.link))
      .children(
        h.span.class(className(styles.icon)).children(Icon(h, { name: "page", size: "Small" })),
        h.span.class(className(styles.label)).children(item.label),
        Option.match(item.maybeStatus, {
          onNone: () => null,
          onSome: (status) =>
            h.span
              .attr("title", status)
              .class(className(styles.status))
              .children(
                h.span.class(className(styles.dot)),
                h.span.class(className(styles.statusText)).children(status),
              ),
        }),
      ),
    item.children.length === 0
      ? null
      : h.ul
          .class(className(styles.list, styles.nested))
          .children(item.children.map((child) => TreeRow(h, child))),
  );

export const TreeList = <M>(
  h: Html.H<M>,
  options: { readonly label: string; readonly items: ReadonlyArray<TreeItem> },
) =>
  h.ul
    .attr("aria-label", options.label)
    .class(className(styles.list))
    .children(options.items.map((item) => TreeRow(h, item)));
