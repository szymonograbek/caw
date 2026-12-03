import * as stylex from "@stylexjs/stylex";
import type { Html, HtmlBuilder } from "foldkit/html";
import { className } from "./class-name.ts";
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

/** The path of links to where the current page sits, nearest last. */
export const breadcrumb = <Message>(
  config: Readonly<{
    label: string;
    items: ReadonlyArray<{ readonly id: string; readonly label: string; readonly href: string }>;
  }>,
  h: HtmlBuilder<Message>,
): Html =>
  h.nav(
    [h.AriaLabel(config.label)],
    [
      h.ol(
        [h.Class(className(styles.list))],
        config.items.map((item) =>
          h.keyed("li")(
            item.id,
            [h.Class(className(styles.item))],
            [
              h.a([h.Href(item.href), h.Class(className(styles.link))], [item.label]),
              h.span([h.AriaHidden(true), h.Class(className(styles.separator))], ["/"]),
            ],
          ),
        ),
      ),
    ],
  );
