import * as stylex from "@stylexjs/stylex";
import type { Html, HtmlBuilder } from "foldkit/html";
import { className } from "./class-name.ts";
import type { CrowGround } from "./crow.ts";
import { crow } from "./crow.ts";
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
  /** Each avatar after the first tucks under the one before, cut out by a ring of the page's colour. */
  stacked: {
    boxShadow: `0 0 0 ${size.focusRing} ${color.page}`,
    marginInlineStart: { default: size.avatarOverlap, ":first-child": space.none },
  },
  /** A thin crimson ring inside the edge that breathes while the Agent is here; outlines paint over the crow. */
  live: {
    animationDuration: motion.breathe,
    animationIterationCount: "infinite",
    animationName: { default: breathe, "@media (prefers-reduced-motion: reduce)": "none" },
    outlineColor: color.accent,
    outlineOffset: size.liveRingInset,
    outlineStyle: "solid",
    outlineWidth: size.liveRing,
  },
  overflow: {
    backgroundColor: color.raised,
    color: color.text,
    fontSize: font.sizeXs,
    fontVariantNumeric: "tabular-nums",
    fontWeight: font.weightMedium,
  },
});

/** One Agent as people know it by sight: its crow on its ground. `label` is its accessible name. */
export type AvatarItem = Readonly<{ id: string; ground: CrowGround; label: string }>;

const face = <Message>(item: AvatarItem, classes: string, h: HtmlBuilder<Message>) =>
  h.keyed("span")(
    item.id,
    [h.Role("img"), h.AriaLabel(item.label), h.Title(item.label), h.Class(classes)],
    [crow({ ground: item.ground, size: "Small", isCalling: false }, h)],
  );

/** An Agent's avatar, a circle the size of a small crow, named on hover too. */
export const avatar = <Message>(item: AvatarItem, h: HtmlBuilder<Message>): Html =>
  face(item, className(styles.avatar), h);

/** How many avatars fit in a stack; past that, the last place sums up the rest as "+N". */
const places = 4;

/**
 * Who is here now, as overlapping avatars with a live ring, in the order
 * given. When more arrive than fit, the last place shows `overflow`'s text for
 * the rest, named by its label. The stack keeps the width of a full one, so
 * avatars that come and go never move what sits beside it.
 */
export const avatarStack = <Message>(
  config: Readonly<{
    label: string;
    items: ReadonlyArray<AvatarItem>;
    overflow: (hidden: ReadonlyArray<AvatarItem>) => Readonly<{ text: string; label: string }>;
  }>,
  h: HtmlBuilder<Message>,
): Html => {
  const shown = config.items.length > places ? config.items.slice(0, places - 1) : config.items;
  const hidden = config.items.slice(shown.length);

  const avatars = shown.map((item) =>
    face(item, className(styles.avatar, styles.stacked, styles.live), h),
  );

  return h.div(
    [h.Role("group"), h.AriaLabel(config.label), h.Class(className(styles.stack))],
    hidden.length === 0 ? avatars : [...avatars, overflowChip(config.overflow(hidden), hidden, h)],
  );
};

const overflowChip = <Message>(
  overflow: Readonly<{ text: string; label: string }>,
  hidden: ReadonlyArray<AvatarItem>,
  h: HtmlBuilder<Message>,
) =>
  h.keyed("span")(
    "overflow",
    [
      h.Role("img"),
      h.AriaLabel(overflow.label),
      h.Title(hidden.map((item) => item.label).join("\n")),
      h.Class(className(styles.avatar, styles.stacked, styles.overflow)),
    ],
    [overflow.text],
  );
