import * as stylex from "@stylexjs/stylex";
import type { Html, HtmlBuilder } from "foldkit/html";
import { className } from "./class-name.ts";
import { breakpoint, color, font, layer, motion, size, space } from "./tokens.stylex.ts";

const styles = stylex.create({
  shell: {
    inset: space.none,
    overflow: "hidden",
    backgroundColor: color.page,
    color: color.text,
    display: "grid",
    fontFamily: font.sans,
    gridTemplateColumns: {
      default: `${size.sidebar} minmax(0, 1fr)`,
      [breakpoint.narrow]: "minmax(0, 1fr)",
    },
    // The shell covers the viewport itself, so the body's default margin and background never show.
    position: "fixed",
  },
  shellRail: {
    gridTemplateColumns: {
      default: `${size.rail} minmax(0, 1fr)`,
      [breakpoint.narrow]: "minmax(0, 1fr)",
    },
  },
  sidebar: {
    padding: space.md,
    gap: space.lg,
    insetBlock: { default: null, [breakpoint.narrow]: space.none },
    backgroundColor: color.sidebar,
    display: "flex",
    flexDirection: "column",
    insetInlineStart: { default: null, [breakpoint.narrow]: space.none },
    position: { default: "static", [breakpoint.narrow]: "fixed" },
    transform: { default: "none", [breakpoint.narrow]: "translateX(-100%)" },
    transitionDuration: motion.fast,
    transitionProperty: "transform",
    transitionTimingFunction: motion.ease,
    zIndex: layer.sidebar,
    height: size.viewportHeight,
    overflowY: "auto",
    width: { default: null, [breakpoint.narrow]: size.sidebar },
  },
  sidebarOpen: {
    transform: "none",
  },
  sidebarRail: {
    paddingInline: { default: space.sm, [breakpoint.narrow]: space.md },
    alignItems: { default: "center", [breakpoint.narrow]: "stretch" },
  },
  scrim: {
    inset: space.none,
    backgroundColor: color.overlay,
    display: { default: "none", [breakpoint.narrow]: "block" },
    position: "fixed",
    zIndex: layer.sidebar,
  },
  main: {
    display: "flex",
    flexDirection: "column",
    height: size.viewportHeight,
    minWidth: space.none,
  },
});

/** Narrow screens slide the sidebar in over the page; wide ones always show it. */
export type SidebarVisibility = "Collapsed" | "Expanded";

/**
 * How wide screens show the sidebar: in `Full`, or as a `Rail` of icons.
 * Narrow screens always slide in the full sidebar.
 */
export type SidebarLayout = "Full" | "Rail";

/** The page frame: the sidebar beside the main column. */
export const appShell = <Message>(
  config: Readonly<{
    sidebarLabel: string;
    sidebar: ReadonlyArray<Html>;
    sidebarVisibility: SidebarVisibility;
    sidebarLayout: SidebarLayout;
    onDismissSidebar: Message;
    main: Html;
  }>,
  h: HtmlBuilder<Message>,
): Html =>
  h.div(
    [h.Class(className(styles.shell, config.sidebarLayout === "Rail" && styles.shellRail))],
    [
      ...(config.sidebarVisibility === "Expanded"
        ? [h.div([h.OnClick(config.onDismissSidebar), h.Class(className(styles.scrim))])]
        : []),
      h.aside(
        [
          h.AriaLabel(config.sidebarLabel),
          h.Class(
            className(
              styles.sidebar,
              config.sidebarLayout === "Rail" && styles.sidebarRail,
              config.sidebarVisibility === "Expanded" && styles.sidebarOpen,
            ),
          ),
        ],
        config.sidebar,
      ),
      h.main([h.Class(className(styles.main))], [config.main]),
    ],
  );
