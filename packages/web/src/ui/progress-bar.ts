import * as stylex from "@stylexjs/stylex";
import { Progress } from "@foldkit/ui";
import type { Html, HtmlBuilder } from "foldkit/html";
import { className } from "./class-name.ts";
import { color, font, radius, size, space } from "./tokens.stylex.ts";

const styles = stylex.create({
  progress: {
    gap: space.sm,
    display: "flex",
    flexDirection: "column",
    minWidth: space.none,
  },
  header: {
    gap: space.sm,
    alignItems: "baseline",
    display: "flex",
    fontSize: font.sizeSm,
    justifyContent: "space-between",
  },
  label: {
    color: color.text,
    overflowWrap: "anywhere",
    minWidth: space.none,
  },
  value: {
    color: color.muted,
    flexShrink: 0,
    fontVariantNumeric: "tabular-nums",
  },
  track: {
    borderRadius: radius.full,
    overflow: "hidden",
    backgroundColor: color.raised,
    height: size.progressTrack,
  },
  // Ink, not crimson: crimson means an Agent at work, and a bar is only how far something got.
  indicator: {
    borderRadius: radius.full,
    backgroundColor: color.text,
    height: size.full,
  },
});

/** A labelled bar filled to `percent` (0 to 100), with the number beside the label. */
export const progressBar = <Message>(
  config: Readonly<{ id: string; label: string; percent: number; valueText: string }>,
  h: HtmlBuilder<Message>,
): Html =>
  Progress.view(
    {
      id: config.id,
      value: config.percent,
      valueText: config.valueText,
      toView: (attributes) =>
        h.div(
          [...attributes.progress, h.Class(className(styles.progress))],
          [
            h.div(
              [h.Class(className(styles.header))],
              [
                h.span([...attributes.label, h.Class(className(styles.label))], [config.label]),
                h.span([h.AriaHidden(true), h.Class(className(styles.value))], [config.valueText]),
              ],
            ),
            h.div(
              [...attributes.track, h.Class(className(styles.track))],
              [h.div([...attributes.indicator, h.Class(className(styles.indicator))])],
            ),
          ],
        ),
    },
    h,
  );
