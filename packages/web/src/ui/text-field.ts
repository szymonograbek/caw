import * as stylex from "@stylexjs/stylex";
import { Input, Textarea } from "@foldkit/ui";
import { Option } from "effect";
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
  description: {
    color: color.muted,
    fontSize: font.sizeXs,
    lineHeight: font.lineTight,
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
    "::placeholder": { color: color.faint },
  },
  multiline: {
    lineHeight: font.lineBody,
    resize: "vertical",
  },
});

interface FieldConfig<Message> {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly placeholder: string;
  readonly maybeDescription: Option.Option<string>;
  readonly onInput: (value: string) => Message;
}

const descriptionView = <Message>(
  maybeDescription: Option.Option<string>,
  attributes: Input.InputAttributes<Message>["description"],
  h: HtmlBuilder<Message>,
) =>
  Option.match(maybeDescription, {
    onNone: () => [],
    onSome: (text) => [h.p([...attributes, h.Class(className(styles.description))], [text])],
  });

/** A labelled one-line text input. */
export const textField = <Message>(config: FieldConfig<Message>, h: HtmlBuilder<Message>): Html =>
  Input.view(
    {
      id: config.id,
      value: config.value,
      placeholder: config.placeholder,
      hasDescription: Option.isSome(config.maybeDescription),
      onInput: config.onInput,
      toView: (attributes) =>
        h.div(
          [h.Class(className(styles.field))],
          [
            h.label([...attributes.label, h.Class(className(styles.label))], [config.label]),
            h.input([
              ...attributes.input,
              h.Autocomplete("off"),
              h.Class(className(styles.control)),
            ]),
            ...descriptionView(config.maybeDescription, attributes.description, h),
          ],
        ),
    },
    h,
  );

/** A labelled multi-line text input. */
export const textAreaField = <Message>(
  config: FieldConfig<Message> & { readonly rows: number },
  h: HtmlBuilder<Message>,
): Html =>
  Textarea.view(
    {
      id: config.id,
      value: config.value,
      placeholder: config.placeholder,
      rows: config.rows,
      hasDescription: Option.isSome(config.maybeDescription),
      onInput: config.onInput,
      toView: (attributes) =>
        h.div(
          [h.Class(className(styles.field))],
          [
            h.label([...attributes.label, h.Class(className(styles.label))], [config.label]),
            h.textarea([
              ...attributes.textarea,
              h.Class(className(styles.control, styles.multiline)),
            ]),
            ...descriptionView(config.maybeDescription, attributes.description, h),
          ],
        ),
    },
    h,
  );
