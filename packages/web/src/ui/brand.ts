import * as stylex from "@stylexjs/stylex";
import type { Html, HtmlBuilder } from "foldkit/html";
import type { SidebarLayout } from "./app-shell.ts";
import { className } from "./class-name.ts";
import { crow } from "./crow.ts";
import { breakpoint, color, font, size, space } from "./tokens.stylex.ts";

const styles = stylex.create({
  row: {
    gap: space.sm,
    paddingInline: space.xs,
    alignItems: "center",
    display: "flex",
    minHeight: size.control,
  },
  rail: {
    paddingInline: { default: space.none, [breakpoint.narrow]: space.xs },
    flexDirection: { default: "column", [breakpoint.narrow]: "row" },
  },
  link: {
    gap: space.sm,
    textDecoration: "none",
    alignItems: "center",
    color: color.text,
    display: "flex",
    flexGrow: 1,
  },
  wordmark: {
    fontSize: font.sizeLg,
    fontWeight: font.weightSemibold,
  },
  railHidden: {
    display: { default: "none", [breakpoint.narrow]: "inline" },
  },
  narrowOnly: {
    display: { default: "none", [breakpoint.narrow]: "flex" },
  },
  wideOnly: {
    display: { default: "flex", [breakpoint.narrow]: "none" },
  },
});

/**
 * The Caw icon and wordmark, linking home, then an action for wide screens
 * (such as collapsing the sidebar) and one for narrow ones. A `Rail` stacks
 * them and drops the wordmark, which stays the link's accessible name.
 */
export const brand = <Message>(
  config: Readonly<{
    name: string;
    homeHref: string;
    layout: SidebarLayout;
    wideAction: Html;
    narrowAction: Html;
  }>,
  h: HtmlBuilder<Message>,
): Html => {
  const isRail = config.layout === "Rail";

  return h.div(
    [h.Class(className(styles.row, isRail && styles.rail))],
    [
      h.a(
        [
          h.Href(config.homeHref),
          ...(isRail ? [h.AriaLabel(config.name)] : []),
          h.Title(config.name),
          h.Class(className(styles.link)),
        ],
        [
          crow({ ground: "Crimson", size: "Small", isCalling: false }, h),
          h.span([h.Class(className(styles.wordmark, isRail && styles.railHidden))], [config.name]),
        ],
      ),
      h.div([h.Class(className(styles.wideOnly))], [config.wideAction]),
      h.div([h.Class(className(styles.narrowOnly))], [config.narrowAction]),
    ],
  );
};
