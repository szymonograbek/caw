import * as stylex from "@stylexjs/stylex";
import type { Html } from "effect/ui/html";
import { Progress } from "effect/ui/kit";
import { className } from "./className.ts";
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
  indicator: {
    borderRadius: radius.full,
    backgroundColor: color.text,
    height: size.full,
  },
});

export const ProgressBar = <M>(
  h: Html.H<M>,
  options: {
    readonly key: string;
    readonly label: string;
    readonly percent: number;
    readonly valueText: string;
  },
) =>
  Progress(h, {
    key: options.key,
    props: { value: options.percent, valueText: options.valueText },
    view: (progress) =>
      progress
        .root(h.div.class(className(styles.progress)))
        .children(
          h.div
            .class(className(styles.header))
            .children(
              progress.label(h.span.class(className(styles.label))).children(options.label),
              progress.value(h.span.class(className(styles.value))).children(options.valueText),
            ),
          progress
            .track(h.div.class(className(styles.track)))
            .children(progress.indicator(h.div.class(className(styles.indicator)))),
        ),
  });
