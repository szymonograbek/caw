import * as stylex from "@stylexjs/stylex";
import { Option } from "effect";
import type { Html } from "effect/ui/html";
import { Field, Input } from "effect/ui/kit";
import { className } from "./className.ts";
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
  wrapping: {
    fieldSizing: "content",
    lineHeight: font.lineBody,
    resize: "none",
    minHeight: size.wrappingFieldMinHeight,
  },
});

interface TextFieldOptions<M> {
  readonly key: string;
  readonly label: string;
  readonly value: string;
  readonly placeholder: string;
  readonly maybeDescription: Option.Option<string>;
  readonly onInput: (value: string) => M;
}

export const TextField = <M>(h: Html.H<M>, options: TextFieldOptions<M>) =>
  Field(h, {
    key: options.key,
    props: { described: Option.isSome(options.maybeDescription) },
    view: (field) =>
      field.root(h.div.class(className(styles.field))).children(
        field.label(h.label.class(className(styles.label))).children(options.label),
        Input(h, {
          element: field.control(h.input),
          props: { value: options.value },
          onUpdate: ({ value }) => options.onInput(value),
        })
          .attrs({ placeholder: options.placeholder, autocomplete: "off" })
          .class(className(styles.control)),
        Option.match(options.maybeDescription, {
          onNone: () => null,
          onSome: (text) =>
            field.description(h.p.class(className(styles.description))).children(text),
        }),
      ),
  });

export const TextAreaField = <M>(
  h: Html.H<M>,
  options: TextFieldOptions<M> & { readonly rows: number },
) =>
  Field(h, {
    key: options.key,
    props: { described: Option.isSome(options.maybeDescription) },
    view: (field) =>
      field.root(h.div.class(className(styles.field))).children(
        field.label(h.label.class(className(styles.label))).children(options.label),
        field
          .control(h.textarea)
          .attrs({ placeholder: options.placeholder, rows: String(options.rows) })
          .value(options.value)
          .on("input", ({ value }) => options.onInput(value))
          .class(className(styles.control, styles.multiline)),
        Option.match(options.maybeDescription, {
          onNone: () => null,
          onSome: (text) =>
            field.description(h.p.class(className(styles.description))).children(text),
        }),
      ),
  });

/**
 * A one-line value in a textarea, so long text wraps where the person can see
 * it. The box grows with the text. Enter sends `onEnter`, as it submits a form
 * from a text input, and never adds a line break; the caller still turns a
 * pasted line break into a space.
 */
export const WrappingTextField = <M>(
  h: Html.H<M>,
  options: TextFieldOptions<M> & { readonly onEnter: M },
) =>
  Field(h, {
    key: options.key,
    props: { described: Option.isSome(options.maybeDescription) },
    view: (field) =>
      field.root(h.div.class(className(styles.field))).children(
        field.label(h.label.class(className(styles.label))).children(options.label),
        field
          .control(h.textarea)
          .attrs({ placeholder: options.placeholder, rows: "2" })
          .value(options.value)
          .on("input", ({ value }) => options.onInput(value))
          .on(
            "keydown",
            ({ key, composing }) => (key === "Enter" && !composing ? options.onEnter : undefined),
            { preventDefault: true },
          )
          .class(className(styles.control, styles.wrapping)),
        Option.match(options.maybeDescription, {
          onNone: () => null,
          onSome: (text) =>
            field.description(h.p.class(className(styles.description))).children(text),
        }),
      ),
  });
