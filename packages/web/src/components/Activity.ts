import * as stylex from "@stylexjs/stylex";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { className } from "./className.ts";
import { color, font, radius, size, space } from "./tokens.stylex.ts";

const styles = stylex.create({
  activity: {
    gap: space.lg,
    alignItems: "center",
    display: "flex",
    minHeight: size.crowSmall,
  },
  chips: {
    margin: space.none,
    padding: space.none,
    gap: space.xs,
    listStyle: "none",
    display: "flex",
    flexWrap: "wrap",
    minWidth: space.none,
  },
  chip: {
    borderRadius: radius.full,
    overflow: "hidden",
    paddingBlock: space.xxs,
    paddingInline: space.md,
    backgroundColor: color.sheet,
    color: color.muted,
    fontSize: font.sizeXs,
    lineHeight: font.lineBody,
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    maxWidth: size.full,
  },
  latest: {
    color: color.text,
  },
});

export const Activity = <M, F extends View.Input<M, unknown>>(
  h: Html.H<M>,
  options: {
    readonly label: string;
    readonly toolsLabel: string;
    readonly face: F;
    readonly tools: ReadonlyArray<{ readonly id: string; readonly name: string }>;
  },
) => {
  const latest = options.tools.length - 1;

  return h.div
    .attrs({ role: "status", "aria-label": options.label })
    .class(className(styles.activity))
    .children(
      options.face,
      latest < 0
        ? null
        : h.ul
            .attr("aria-label", options.toolsLabel)
            .class(className(styles.chips))
            .children(
              options.tools.map((tool, index) =>
                h.li
                  .key(tool.id)
                  .attr("title", tool.name)
                  .class(className(styles.chip, index === latest && styles.latest))
                  .children(tool.name),
              ),
            ),
    );
};
