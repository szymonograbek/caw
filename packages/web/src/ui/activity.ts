import * as stylex from "@stylexjs/stylex";
import type { Html, HtmlBuilder } from "foldkit/html";
import { className } from "./class-name.ts";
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
    backgroundColor: color.sidebar,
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

/**
 * The agent at work: its picture, which should move, then the tools it has
 * called this Turn as small chips, the latest one in full ink. `label` is
 * announced for the whole row.
 */
export const activity = <Message>(
  config: Readonly<{
    label: string;
    toolsLabel: string;
    face: Html;
    tools: ReadonlyArray<{ readonly id: string; readonly name: string }>;
  }>,
  h: HtmlBuilder<Message>,
): Html =>
  h.div(
    [h.Role("status"), h.AriaLabel(config.label), h.Class(className(styles.activity))],
    [
      config.face,
      ...(config.tools.length === 0
        ? []
        : [
            h.ul(
              [h.AriaLabel(config.toolsLabel), h.Class(className(styles.chips))],
              config.tools.map((tool, index) =>
                h.keyed("li")(
                  tool.id,
                  [
                    h.Title(tool.name),
                    h.Class(
                      className(styles.chip, index === config.tools.length - 1 && styles.latest),
                    ),
                  ],
                  [tool.name],
                ),
              ),
            ),
          ]),
    ],
  );
