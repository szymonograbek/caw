import * as stylex from "@stylexjs/stylex";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { IconButton } from "./Button.ts";
import { className } from "./className.ts";
import { color, font, motion, radius, shadow, size, space } from "./tokens.stylex.ts";

const appear = stylex.keyframes({
  from: { opacity: 0 },
  to: { opacity: 1 },
});

const styles = stylex.create({
  panel: {
    borderColor: color.border,
    borderRadius: radius.lg,
    borderStyle: "solid",
    borderWidth: size.hairline,
    animationDuration: { default: motion.fast, "@media (prefers-reduced-motion: reduce)": "0s" },
    animationName: appear,
    animationTimingFunction: motion.ease,
    backgroundColor: color.surface,
    boxShadow: shadow.composer,
    display: "flex",
    flexDirection: "column",
    minWidth: space.none,
  },
  header: {
    gap: space.sm,
    paddingBlock: space.xs,
    alignItems: "center",
    backgroundColor: color.surface,
    display: "flex",
    paddingInlineEnd: space.xs,
    paddingInlineStart: space.md,
    position: "sticky",
    zIndex: 1,
    borderBottomColor: color.border,
    borderBottomStyle: "solid",
    borderBottomWidth: size.hairline,
    minHeight: size.control,
    top: space.none,
  },
  headerStart: {
    overflow: "hidden",
    color: color.text,
    flexGrow: 1,
    fontSize: font.sizeSm,
    fontWeight: font.weightSemibold,
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    minWidth: space.none,
  },
});

/**
 * A panel in a page's side rail. `pointer` reports a mouse or pen arriving and leaving, and
 * `onEngage` a press or focus inside it, so a passing preview can tell a person who means to
 * use the panel from one moving across it.
 */
export const RailPanel = <M, H extends View.Input<M, unknown>, C extends View.Children<M>>(
  h: Html.H<M>,
  options: {
    readonly label: string;
    readonly header: H;
    readonly content: C;
    readonly onPointerEnter: M;
    readonly onPointerLeave: M;
    readonly onEngage: M;
  },
) =>
  h.section
    .attrs({ "aria-label": options.label })
    .on("pointerenter", ({ pointerType }) =>
      pointerType === "touch" ? undefined : options.onPointerEnter,
    )
    .on("pointerleave", ({ pointerType }) =>
      pointerType === "touch" ? undefined : options.onPointerLeave,
    )
    .on("pointerdown", () => options.onEngage)
    .on("focusin", ({ within }) => (within ? undefined : options.onEngage))
    .class(className(styles.panel))
    .children(options.header, options.content);

/** The top of a pinned rail panel: what it shows, then a close button. */
export const RailPanelHeader = <M, S extends View.Input<M, unknown>>(
  h: Html.H<M>,
  options: { readonly start: S; readonly closeLabel: string; readonly onClose: M },
) =>
  h.header.class(className(styles.header)).children(
    h.div.class(className(styles.headerStart)).children(options.start),
    IconButton(h, {
      label: options.closeLabel,
      icon: "close",
      onPress: options.onClose,
      isDisabled: false,
      variant: "Ghost",
    }),
  );
