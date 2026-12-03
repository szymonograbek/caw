import * as stylex from "@stylexjs/stylex";
import type { Html } from "effect/ui/html";
import { className } from "./className.ts";
import { color, font, space } from "./tokens.stylex.ts";

const styles = stylex.create({
  list: {
    margin: space.none,
    padding: space.none,
    gap: space.xs,
    listStyle: "none",
    color: color.muted,
    display: "flex",
    flexWrap: "wrap",
    fontSize: font.sizeSm,
  },
  item: {
    gap: space.xs,
    display: "flex",
    minWidth: space.none,
  },
  separator: {
    color: color.faint,
  },
  link: {
    textDecoration: { default: "none", ":hover": "underline" },
    color: color.muted,
    overflowWrap: "anywhere",
  },
});

export interface BreadcrumbItem {
  readonly id: string;
  readonly label: string;
  readonly href: string;
}

export const Breadcrumb = <M>(
  h: Html.H<M>,
  options: { readonly label: string; readonly items: ReadonlyArray<BreadcrumbItem> },
) =>
  h.nav.attrs({ "aria-label": options.label }).children(
    h.ol.class(className(styles.list)).children(
      options.items.map((item) =>
        h.li
          .key(item.id)
          .class(className(styles.item))
          .children(
            h.a.attr("href", item.href).class(className(styles.link)).children(item.label),
            h.span
              .attrs({ "aria-hidden": "true" })
              .class(className(styles.separator))
              .children("/"),
          ),
      ),
    ),
  );
