import * as stylex from "@stylexjs/stylex";
import { Option } from "effect";
import type { Renderer } from "effect/ui";
import type { Html } from "effect/ui/html";
import { Field } from "effect/ui/kit";
import { IconButton } from "./Button.ts";
import { className } from "./className.ts";
import { color, font, radius, shadow, size, space } from "./tokens.stylex.ts";

const styles = stylex.create({
  box: {
    borderColor: { default: color.border, ":focus-within": color.borderStrong },
    borderRadius: radius.composer,
    borderStyle: "solid",
    borderWidth: size.hairline,
    gap: space.sm,
    paddingBlock: space.md,
    alignItems: "flex-end",
    backgroundColor: color.surface,
    boxShadow: shadow.composer,
    boxSizing: "border-box",
    display: "flex",
    paddingInlineEnd: space.md,
    paddingInlineStart: space.lg,
    width: size.full,
  },
  input: {
    fieldSizing: "content",
    borderStyle: "none",
    outline: "none",
    paddingBlock: space.sm,
    paddingInline: space.none,
    backgroundColor: color.transparent,
    color: color.text,
    fontFamily: font.sans,
    fontSize: font.sizeMd,
    lineHeight: font.lineBody,
    resize: "none",
    maxHeight: size.composerMaxHeight,
    minHeight: size.composerMinHeight,
    overflowY: "auto",
    width: size.full,
    "::placeholder": { color: color.faint },
  },
  actions: {
    gap: space.sm,
    alignItems: "center",
    display: "flex",
    justifyContent: "flex-end",
  },
});

export type ComposerAction = "Send" | "Stop";

const actionIcon = { Send: "arrowUp", Stop: "stop" } as const;

export const Composer = <M>(
  h: Html.H<M>,
  options: {
    readonly key: string;
    readonly maybeRef: Option.Option<Renderer.Ref<HTMLTextAreaElement>>;
    readonly label: string;
    readonly placeholder: string;
    readonly value: string;
    readonly onInput: (value: string) => M;
    readonly onSubmit: M;
    readonly action: ComposerAction;
    readonly actionLabel: string;
    readonly onAction: M;
    readonly isActionEnabled: boolean;
  },
) => {
  const textarea = Option.match(options.maybeRef, {
    onNone: () => h.textarea,
    onSome: (ref) => h.textarea.ref(ref),
  });

  return Field(h, {
    key: options.key,
    view: (field) =>
      field.root(h.div.class(className(styles.box))).children(
        field
          .control(textarea)
          .attrs({ "aria-label": options.label, placeholder: options.placeholder, rows: "1" })
          .value(options.value)
          .on("input", ({ value }) => options.onInput(value))
          .on(
            "keydown",
            ({ key, shift, composing }) =>
              key === "Enter" && !shift && !composing ? options.onSubmit : undefined,
            { preventDefault: true },
          )
          .class(className(styles.input)),
        h.div.class(className(styles.actions)).children(
          IconButton(h, {
            label: options.actionLabel,
            icon: actionIcon[options.action],
            onPress: options.onAction,
            isDisabled: !options.isActionEnabled,
            variant: options.action,
          }),
        ),
      ),
  });
};
