import * as stylex from "@stylexjs/stylex";
import type { Html } from "effect/ui/html";
import { className } from "./className.ts";
import type { CrowGround } from "./Crow.ts";
import { Crow } from "./Crow.ts";
import { color, font, motion, radius, size, space } from "./tokens.stylex.ts";

const breathe = stylex.keyframes({
  "0%, 100%": { outlineColor: color.accent },
  "50%": { outlineColor: color.transparent },
});

const styles = stylex.create({
  avatar: {
    borderRadius: radius.full,
    overflow: "hidden",
    alignItems: "center",
    display: "inline-flex",
    flexShrink: 0,
    justifyContent: "center",
    position: "relative",
    height: size.crowSmall,
    width: size.crowSmall,
  },
  stack: {
    alignItems: "center",
    display: "flex",
    flexShrink: 0,
    justifyContent: "flex-end",
    width: size.avatarStack,
  },
  stacked: {
    boxShadow: `0 0 0 ${size.focusRing} ${color.page}`,
    marginInlineStart: { default: size.avatarOverlap, ":first-child": space.none },
  },
  live: {
    animationDuration: motion.breathe,
    animationIterationCount: "infinite",
    animationName: { default: breathe, "@media (prefers-reduced-motion: reduce)": "none" },
    outlineColor: color.accent,
    outlineOffset: size.liveRingInset,
    outlineStyle: "solid",
    outlineWidth: size.liveRing,
  },
  initial: {
    borderColor: color.borderStrong,
    borderStyle: "solid",
    borderWidth: size.hairline,
    backgroundColor: color.raised,
    boxSizing: "border-box",
    color: color.text,
    fontSize: font.sizeXs,
    fontWeight: font.weightSemibold,
    textTransform: "uppercase",
  },
  overflow: {
    backgroundColor: color.raised,
    color: color.text,
    fontSize: font.sizeXs,
    fontVariantNumeric: "tabular-nums",
    fontWeight: font.weightMedium,
  },
});

export interface AvatarItem {
  readonly id: string;
  readonly ground: CrowGround;
  readonly label: string;
}

export interface AvatarOverflow {
  readonly text: string;
  readonly label: string;
}

const face = <M>(h: Html.H<M>, item: AvatarItem, classes: string) =>
  h.span
    .key(item.id)
    .attrs({ role: "img", "aria-label": item.label, title: item.label })
    .class(classes)
    .children(Crow(h, { ground: item.ground, size: "Small", isCalling: false }));

export const Avatar = <M>(h: Html.H<M>, item: AvatarItem) =>
  face(h, item, className(styles.avatar));

/** A person's face where there is no picture: the first letter of their name, in a circle. */
export const InitialAvatar = <M>(
  h: Html.H<M>,
  options: { readonly name: string; readonly label: string },
) =>
  h.span
    .attrs({ role: "img", "aria-label": options.label, title: options.label })
    .class(className(styles.avatar, styles.initial))
    .children(Array.from(options.name.trim())[0] ?? "");

const places = 4;

const overflowChip = <M>(
  h: Html.H<M>,
  overflow: AvatarOverflow,
  hidden: ReadonlyArray<AvatarItem>,
) =>
  h.span
    .key("overflow")
    .attrs({
      role: "img",
      "aria-label": overflow.label,
      title: hidden.map((item) => item.label).join("\n"),
    })
    .class(className(styles.avatar, styles.stacked, styles.overflow))
    .children(overflow.text);

export const AvatarStack = <M>(
  h: Html.H<M>,
  options: {
    readonly label: string;
    readonly items: ReadonlyArray<AvatarItem>;
    readonly overflow: (hidden: ReadonlyArray<AvatarItem>) => AvatarOverflow;
  },
) => {
  const shown = options.items.length > places ? options.items.slice(0, places - 1) : options.items;
  const hidden = options.items.slice(shown.length);

  const avatars = shown.map((item) =>
    face(h, item, className(styles.avatar, styles.stacked, styles.live)),
  );

  return h.div
    .attrs({ role: "group", "aria-label": options.label })
    .class(className(styles.stack))
    .children(
      avatars,
      hidden.length === 0 ? null : overflowChip(h, options.overflow(hidden), hidden),
    );
};
