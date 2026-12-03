import * as stylex from "@stylexjs/stylex";
import { Select } from "@foldkit/ui";
import type { Html, HtmlBuilder } from "foldkit/html";
import { className } from "./class-name.ts";
import { color, font, radius, size, space } from "./tokens.stylex.ts";

const styles = stylex.create({
  field: {
    gap: space.xs,
    display: "flex",
    flexDirection: "column",
  },
  label: {
    color: color.text,
    fontSize: font.sizeSm,
    fontWeight: font.weightMedium,
  },
  control: {
    borderColor: { default: color.border, ":focus": color.borderStrong },
    borderRadius: radius.md,
    borderStyle: "solid",
    borderWidth: size.hairline,
    outline: "none",
    paddingBlock: space.sm,
    paddingInline: space.md,
    backgroundColor: color.page,
    boxSizing: "border-box",
    color: color.text,
    fontFamily: font.sans,
    fontSize: font.sizeMd,
    maxWidth: size.full,
  },
});

/** A labelled native select; `value` is the chosen option's `value`. */
export const selectField = <Message>(
  config: Readonly<{
    id: string;
    label: string;
    value: string;
    options: ReadonlyArray<{ readonly value: string; readonly label: string }>;
    onChange: (value: string) => Message;
  }>,
  h: HtmlBuilder<Message>,
): Html =>
  Select.view(
    {
      id: config.id,
      value: config.value,
      onChange: config.onChange,
      toView: (attributes) =>
        h.div(
          [h.Class(className(styles.field))],
          [
            h.label([...attributes.label, h.Class(className(styles.label))], [config.label]),
            h.select(
              [...attributes.select, h.Class(className(styles.control))],
              config.options.map((option) =>
                h.keyed("option")(
                  option.value,
                  [h.Value(option.value), h.Selected(option.value === config.value)],
                  [option.label],
                ),
              ),
            ),
          ],
        ),
    },
    h,
  );
