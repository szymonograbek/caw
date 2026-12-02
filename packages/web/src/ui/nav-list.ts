import * as stylex from "@stylexjs/stylex";
import { Nav } from "@foldkit/ui";
import { Array, Option } from "effect";
import type { Html, HtmlBuilder } from "foldkit/html";
import type { SidebarLayout } from "./app-shell.ts";
import { className } from "./class-name.ts";
import { breakpoint, color, font, radius, size, space } from "./tokens.stylex.ts";

const styles = stylex.create({
  nav: {
    gap: space.xs,
    display: "flex",
    flexDirection: "column",
  },
  heading: {
    margin: space.none,
    paddingInline: space.sm,
    color: color.faint,
    fontSize: font.sizeXs,
    fontWeight: font.weightMedium,
  },
  list: {
    margin: space.none,
    padding: space.none,
    gap: space.xxs,
    listStyle: "none",
    display: "flex",
    flexDirection: "column",
  },
  link: {
    borderRadius: radius.md,
    gap: space.md,
    paddingBlock: space.sm,
    paddingInline: space.sm,
    textDecoration: "none",
    alignItems: "center",
    backgroundColor: { default: color.transparent, ":hover": color.hover },
    color: { default: color.muted, ":hover": color.text },
    display: "flex",
    fontSize: font.sizeMd,
    fontWeight: font.weightMedium,
    lineHeight: font.lineTight,
    outlineColor: { default: null, ":focus-visible": color.focus },
    outlineStyle: { default: null, ":focus-visible": "solid" },
    outlineWidth: { default: null, ":focus-visible": size.focusRing },
  },
  label: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  current: {
    backgroundColor: color.selected,
    color: color.text,
  },
  // A rail shows only the pictures, and only on wide screens: narrow ones slide in the full sidebar.
  railHidden: {
    display: { default: "none", [breakpoint.narrow]: "block" },
  },
  railLink: {
    paddingInline: { default: space.xs, [breakpoint.narrow]: space.sm },
    justifyContent: { default: "center", [breakpoint.narrow]: "flex-start" },
  },
});

export interface NavItem {
  readonly id: string;
  readonly label: string;
  readonly href: string;
  readonly isCurrent: boolean;
  /** A picture before the label, such as the Agent's crow. */
  readonly leading: Html;
  /** A line the tooltip shows under the label, such as what the Agent does. */
  readonly maybeDetail: Option.Option<string>;
}

/** The label, which a rail hides and a long name truncates, then the detail on its own line. */
const tooltip = (item: NavItem) => [item.label, ...Option.toArray(item.maybeDetail)].join("\n");

/**
 * A titled list of links, each led by a picture; the current one is highlighted
 * and marked `aria-current`. In a `Rail` only the pictures show, and each label
 * stays as the link's accessible name. The tooltip shows the label and detail.
 */
export const navList = <Message>(
  config: Readonly<{ heading: string; items: ReadonlyArray<NavItem>; layout: SidebarLayout }>,
  h: HtmlBuilder<Message>,
): Html => {
  const isRail = config.layout === "Rail";

  return Nav.view({
    items: config.items.map((item) => item.href),
    ariaLabel: config.heading,
    toHref: (href) => href,
    isItemCurrent: (href) => config.items.some((item) => item.isCurrent && item.href === href),
    toView: ({ nav, items }) =>
      h.nav(
        [...nav, h.Class(className(styles.nav))],
        [
          h.h2([h.Class(className(styles.heading, isRail && styles.railHidden))], [config.heading]),
          h.ul(
            [h.Class(className(styles.list))],
            Array.zipWith(config.items, items, (item, { isCurrent, link }) =>
              h.keyed("li")(
                item.id,
                [],
                [
                  h.a(
                    [
                      ...link,
                      ...(isRail ? [h.AriaLabel(item.label)] : []),
                      h.Title(tooltip(item)),
                      h.Class(
                        className(
                          styles.link,
                          isRail && styles.railLink,
                          isCurrent && styles.current,
                        ),
                      ),
                    ],
                    [
                      item.leading,
                      h.span(
                        [h.Class(className(styles.label, isRail && styles.railHidden))],
                        [item.label],
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
  });
};
