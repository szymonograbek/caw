import * as stylex from "@stylexjs/stylex";
import { Button } from "@foldkit/ui";
import type { Html, HtmlBuilder } from "foldkit/html";
import { className } from "./class-name.ts";
import { color, font, radius, size, space } from "./tokens.stylex.ts";

const styles = stylex.create({
  group: {
    padding: space.xxs,
    borderRadius: radius.md,
    gap: space.xxs,
    backgroundColor: color.raised,
    display: "inline-flex",
    flexShrink: 0,
  },
  option: {
    borderRadius: radius.sm,
    borderStyle: "none",
    paddingBlock: space.xs,
    paddingInline: space.md,
    backgroundColor: color.transparent,
    color: { default: color.muted, ":hover": color.text },
    cursor: "pointer",
    fontFamily: font.sans,
    fontSize: font.sizeSm,
    fontWeight: font.weightMedium,
    outlineColor: { default: null, ":focus-visible": color.focus },
    outlineStyle: { default: null, ":focus-visible": "solid" },
    outlineWidth: { default: null, ":focus-visible": size.focusRing },
  },
  selected: {
    backgroundColor: color.surface,
    color: color.text,
  },
});

/** A row of buttons that pick one of a few views; the picked one is pressed. */
export const segmentedControl = <Message>(
  config: Readonly<{
    label: string;
    options: ReadonlyArray<{
      readonly id: string;
      readonly label: string;
      readonly isSelected: boolean;
      readonly onClick: Message;
    }>;
  }>,
  h: HtmlBuilder<Message>,
): Html =>
  h.div(
    [h.Role("group"), h.AriaLabel(config.label), h.Class(className(styles.group))],
    config.options.map((option) =>
      h.keyed("span")(
        option.id,
        [],
        [
          Button.view(
            {
              onClick: option.onClick,
              toView: (attributes) =>
                h.button(
                  [
                    ...attributes.button,
                    h.AriaPressed(option.isSelected ? "true" : "false"),
                    h.Class(className(styles.option, option.isSelected && styles.selected)),
                  ],
                  [option.label],
                ),
            },
            h,
          ),
        ],
      ),
    ),
  );
