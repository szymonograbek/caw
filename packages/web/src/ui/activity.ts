import * as stylex from "@stylexjs/stylex";
import type { Html, HtmlBuilder } from "foldkit/html";
import { className } from "./class-name.ts";
import { color, font, motion, opacity, radius, size, space } from "./tokens.stylex.ts";

const pulse = stylex.keyframes({
  "0%, 80%, 100%": { opacity: opacity.dim },
  "40%": { opacity: opacity.full },
});

const styles = stylex.create({
  activity: {
    gap: space.sm,
    alignItems: "flex-start",
    display: "flex",
    flexDirection: "column",
  },
  chips: {
    margin: space.none,
    padding: space.none,
    gap: space.xs,
    listStyle: "none",
    display: "flex",
    flexWrap: "wrap",
  },
  chip: {
    borderColor: color.border,
    borderRadius: radius.full,
    borderStyle: "solid",
    borderWidth: size.hairline,
    overflow: "hidden",
    paddingBlock: space.xxs,
    paddingInline: space.sm,
    color: color.muted,
    fontFamily: font.mono,
    fontSize: font.sizeXs,
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    maxWidth: size.full,
  },
  dots: {
    gap: space.xs,
    paddingBlock: space.sm,
    display: "flex",
  },
  dot: {
    borderRadius: radius.full,
    animationDuration: motion.slow,
    animationIterationCount: "infinite",
    animationName: pulse,
    backgroundColor: color.muted,
    height: size.dot,
    width: size.dot,
  },
  second: {
    animationDelay: motion.staggerSecond,
  },
  third: {
    animationDelay: motion.staggerThird,
  },
});

/**
 * The agent at work: the tools it has called this Turn as small chips, then
 * three pulsing dots. `label` is announced instead of the dots.
 */
export const activity = <Message>(
  config: Readonly<{
    label: string;
    toolsLabel: string;
    tools: ReadonlyArray<{ readonly id: string; readonly name: string }>;
  }>,
  h: HtmlBuilder<Message>,
): Html =>
  h.div(
    [h.Role("status"), h.AriaLabel(config.label), h.Class(className(styles.activity))],
    [
      ...(config.tools.length === 0
        ? []
        : [
            h.ul(
              [h.AriaLabel(config.toolsLabel), h.Class(className(styles.chips))],
              config.tools.map((tool) =>
                h.keyed("li")(
                  tool.id,
                  [h.Title(tool.name), h.Class(className(styles.chip))],
                  [tool.name],
                ),
              ),
            ),
          ]),
      h.div(
        [h.AriaHidden(true), h.Class(className(styles.dots))],
        [
          h.span([h.Class(className(styles.dot))]),
          h.span([h.Class(className(styles.dot, styles.second))]),
          h.span([h.Class(className(styles.dot, styles.third))]),
        ],
      ),
    ],
  );
