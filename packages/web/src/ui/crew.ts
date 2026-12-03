import * as stylex from "@stylexjs/stylex";
import { Button } from "@foldkit/ui";
import type { Html, HtmlBuilder } from "foldkit/html";
import { className } from "./class-name.ts";
import type { CrowGround } from "./crow.ts";
import { crow } from "./crow.ts";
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
  /** The co-worker whose chat is open: a pill of the selected tone behind its crow. */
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
  /** A crimson ring that breathes while the Agent works, the same as on a Page it is on. */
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

export type CrewMate<Message> = Readonly<{
  id: string;
  ground: CrowGround;
  /** The accessible name: who it is, and what it is doing when it works. */
  label: string;
  /** The tooltip: the label, with more about the Agent under it. */
  tooltip: string;
  isWorking: boolean;
  isOpen: boolean;
  onClick: Message;
}>;

/**
 * The people you work with, as their crows: a press opens one. A crow whose
 * Agent is working breathes; the one whose chat is open sits on a pill.
 */
export const crew = <Message>(
  config: Readonly<{
    label: string;
    mates: ReadonlyArray<CrewMate<Message>>;
    end: ReadonlyArray<Html>;
  }>,
  h: HtmlBuilder<Message>,
): Html =>
  h.div(
    [h.Role("group"), h.AriaLabel(config.label), h.Class(className(styles.crew))],
    [
      ...config.mates.map((mate) =>
        h.keyed("span")(
          mate.id,
          [h.Class(className(styles.slot))],
          [
            Button.view(
              {
                onClick: mate.onClick,
                toView: (attributes) =>
                  h.button(
                    [
                      ...attributes.button,
                      h.AriaLabel(mate.label),
                      h.AriaPressed(mate.isOpen ? "true" : "false"),
                      h.Title(mate.tooltip),
                      h.Class(className(styles.mate, mate.isOpen && styles.open)),
                    ],
                    [
                      h.span(
                        [h.Class(className(styles.face, mate.isWorking && styles.working))],
                        [crow({ ground: mate.ground, size: "Small", isCalling: false }, h)],
                      ),
                    ],
                  ),
              },
              h,
            ),
          ],
        ),
      ),
      ...config.end,
    ],
  );
