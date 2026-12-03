import * as stylex from "@stylexjs/stylex";
import { Option } from "effect";
import type { Html, HtmlBuilder } from "foldkit/html";
import { className } from "./class-name.ts";
import { icon } from "./icon.ts";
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
  /** A short line about what is happening to it right now, shown at the row's end. */
  readonly maybeStatus: Option.Option<string>;
  readonly children: ReadonlyArray<TreeItem>;
}

const itemView = <Message>(item: TreeItem, h: HtmlBuilder<Message>): Html =>
  h.keyed("li")(
    item.id,
    [],
    [
      h.a(
        [h.Href(item.href), h.Class(className(styles.link))],
        [
          h.span([h.Class(className(styles.icon))], [icon("page", "Small", h)]),
          h.span([h.Class(className(styles.label))], [item.label]),
          ...Option.match(item.maybeStatus, {
            onNone: () => [],
            onSome: (status) => [
              h.span(
                [h.Title(status), h.Class(className(styles.status))],
                [
                  h.span([h.Class(className(styles.dot))]),
                  h.span([h.Class(className(styles.statusText))], [status]),
                ],
              ),
            ],
          }),
        ],
      ),
      ...(item.children.length === 0
        ? []
        : [
            h.ul(
              [h.Class(className(styles.list, styles.nested))],
              item.children.map((child) => itemView(child, h)),
            ),
          ]),
    ],
  );

/** Links in a tree, each nested under its parent; a status, when present, ends the row. */
export const treeList = <Message>(
  config: Readonly<{ label: string; items: ReadonlyArray<TreeItem> }>,
  h: HtmlBuilder<Message>,
): Html =>
  h.ul(
    [h.AriaLabel(config.label), h.Class(className(styles.list))],
    config.items.map((item) => itemView(item, h)),
  );
