import * as stylex from "@stylexjs/stylex";
import { Textarea } from "@foldkit/ui";
import { Option } from "effect";
import type { Html, HtmlBuilder } from "foldkit/html";
import { iconButton } from "./button.ts";
import { className } from "./class-name.ts";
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

/** What the round button does: send the draft, or stop the reply in progress. */
export type ComposerAction = "Send" | "Stop";

/**
 * The message box: Enter sends, Shift+Enter starts a new line, and the round
 * button sends or, while the agent works, stops.
 */
export const composer = <Message>(
  config: Readonly<{
    id: string;
    label: string;
    placeholder: string;
    value: string;
    onInput: (value: string) => Message;
    onSubmit: Message;
    action: ComposerAction;
    actionLabel: string;
    onAction: Message;
    isActionEnabled: boolean;
  }>,
  h: HtmlBuilder<Message>,
): Html =>
  h.div(
    [h.Class(className(styles.box))],
    [
      Textarea.view(
        {
          id: config.id,
          value: config.value,
          placeholder: config.placeholder,
          rows: 1,
          onInput: config.onInput,
          toView: (attributes) =>
            h.textarea([
              ...attributes.textarea,
              h.AriaLabel(config.label),
              h.OnKeyDownPreventDefault((key, modifiers) =>
                key === "Enter" && !modifiers.shiftKey
                  ? Option.some(config.onSubmit)
                  : Option.none(),
              ),
              h.Class(className(styles.input)),
            ]),
        },
        h,
      ),
      h.div(
        [h.Class(className(styles.actions))],
        [
          iconButton(
            {
              label: config.actionLabel,
              icon: config.action === "Send" ? "arrowUp" : "stop",
              onClick: config.onAction,
              isDisabled: !config.isActionEnabled,
              variant: config.action,
            },
            h,
          ),
        ],
      ),
    ],
  );
