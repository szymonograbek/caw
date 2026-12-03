import * as stylex from "@stylexjs/stylex";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { Button as KitButton } from "effect/ui/kit";
import { className } from "./className.ts";
import type { CrowGround } from "./Crow.ts";
import { Crow } from "./Crow.ts";
import { color, motion, radius, size, space } from "./tokens.stylex.ts";

const breathe = stylex.keyframes({
  "0%, 100%": { outlineColor: color.accent },
  "50%": { outlineColor: color.transparent },
});

const styles = stylex.create({
  crew: {
    gap: space.xxs,
    paddingBlock: space.xxs,
    alignItems: "center",
    display: "flex",
    scrollbarWidth: "none",
    minWidth: space.none,
    overflowX: "auto",
  },
  mate: {
    padding: space.xs,
    borderColor: color.transparent,
    borderRadius: radius.md,
    borderStyle: "solid",
    borderWidth: size.hairline,
    backgroundColor: { default: color.transparent, ":hover": color.hover },
    cursor: "pointer",
    display: "flex",
    flexShrink: 0,
    outlineColor: { default: null, ":focus-visible": color.focus },
    outlineOffset: { default: null, ":focus-visible": space.xxs },
    outlineStyle: { default: null, ":focus-visible": "solid" },
    outlineWidth: { default: null, ":focus-visible": size.focusRing },
    position: "relative",
  },
  open: {
    backgroundColor: color.selected,
  },
  slot: {
    display: "flex",
    flexShrink: 0,
  },
  face: {
    borderRadius: radius.sm,
    overflow: "hidden",
    display: "flex",
  },
  working: {
    animationDuration: motion.breathe,
    animationIterationCount: "infinite",
    animationName: { default: breathe, "@media (prefers-reduced-motion: reduce)": "none" },
    outlineColor: color.accent,
    outlineOffset: size.liveRingInset,
    outlineStyle: "solid",
    outlineWidth: size.liveRing,
  },
});

export interface CrewMate<M> {
  readonly id: string;
  readonly ground: CrowGround;
  readonly label: string;
  readonly tooltip: string;
  readonly isWorking: boolean;
  readonly isOpen: boolean;
  readonly onPress: M;
}

export const Crew = <M, E extends View.Children<M>>(
  h: Html.H<M>,
  options: { readonly label: string; readonly mates: ReadonlyArray<CrewMate<M>>; readonly end: E },
) =>
  h.div
    .attrs({ role: "group", "aria-label": options.label })
    .class(className(styles.crew))
    .children(
      options.mates.map((mate) =>
        h.span
          .key(mate.id)
          .class(className(styles.slot))
          .children(
            KitButton(h, { onPress: mate.onPress })
              .attrs({
                "aria-label": mate.label,
                "aria-pressed": mate.isOpen ? "true" : "false",
                title: mate.tooltip,
              })
              .class(className(styles.mate, mate.isOpen && styles.open))
              .children(
                h.span
                  .class(className(styles.face, mate.isWorking && styles.working))
                  .children(Crow(h, { ground: mate.ground, size: "Small", isCalling: false })),
              ),
          ),
      ),
      options.end,
    );
