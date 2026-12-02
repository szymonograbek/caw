import * as stylex from "@stylexjs/stylex";
import { Button } from "@foldkit/ui";
import { Option } from "effect";
import type { Html, HtmlBuilder } from "foldkit/html";
import { className } from "./class-name.ts";
import type { IconName } from "./icon.ts";
import { icon } from "./icon.ts";
import { color, font, motion, opacity, radius, size, space } from "./tokens.stylex.ts";

const styles = stylex.create({
  base: {
    borderColor: color.transparent,
    borderRadius: radius.md,
    borderStyle: "solid",
    borderWidth: size.hairline,
    gap: space.sm,
    paddingInline: space.md,
    alignItems: "center",
    cursor: { default: "pointer", ":disabled": "default" },
    display: "inline-flex",
    flexShrink: 0,
    fontFamily: font.sans,
    fontSize: font.sizeSm,
    fontWeight: font.weightMedium,
    justifyContent: "center",
    opacity: { default: null, ":disabled": opacity.disabled },
    outlineColor: { default: null, ":focus-visible": color.focus },
    outlineOffset: { default: null, ":focus-visible": space.xxs },
    outlineStyle: { default: null, ":focus-visible": "solid" },
    outlineWidth: { default: null, ":focus-visible": size.focusRing },
    transitionDuration: motion.fast,
    transitionProperty: "background-color, color, border-color, opacity",
    transitionTimingFunction: motion.ease,
    whiteSpace: "nowrap",
    minHeight: size.control,
  },
  primary: {
    backgroundColor: color.inverse,
    color: color.onInverse,
  },
  secondary: {
    borderColor: color.border,
    backgroundColor: { default: color.transparent, ":hover": color.hover },
    color: color.text,
  },
  ghost: {
    backgroundColor: { default: color.transparent, ":hover": color.hover },
    color: { default: color.muted, ":hover": color.text },
  },
  wide: {
    justifyContent: "flex-start",
    width: size.full,
  },
  iconOnly: {
    borderRadius: radius.full,
    paddingInline: space.none,
    minWidth: size.control,
  },
  send: {
    borderRadius: radius.full,
    paddingInline: space.none,
    backgroundColor: color.inverse,
    color: color.onInverse,
    minWidth: size.control,
  },
});

export type ButtonVariant = "Primary" | "Secondary" | "Ghost";

const variantStyle = {
  Primary: styles.primary,
  Secondary: styles.secondary,
  Ghost: styles.ghost,
} as const;

/** Text button: `Primary` for the one main action, `Secondary` beside it, `Ghost` for quiet ones. */
export const button = <Message>(
  config: Readonly<{
    label: string;
    variant: ButtonVariant;
    onClick: Message;
    isDisabled: boolean;
    maybeIcon: Option.Option<IconName>;
    isWide: boolean;
  }>,
  h: HtmlBuilder<Message>,
): Html =>
  Button.view(
    {
      onClick: config.onClick,
      isDisabled: config.isDisabled,
      toView: (attributes) =>
        h.button(
          [
            ...attributes.button,
            h.Class(
              className(styles.base, variantStyle[config.variant], config.isWide && styles.wide),
            ),
          ],
          [
            ...Option.match(config.maybeIcon, {
              onNone: () => [],
              onSome: (name) => [icon(name, "Small", h)],
            }),
            config.label,
          ],
        ),
    },
    h,
  );

/** A submit button for the surrounding form. */
export const submitButton = <Message>(
  config: Readonly<{ label: string; isDisabled: boolean }>,
  h: HtmlBuilder<Message>,
): Html =>
  Button.view(
    {
      type: "submit",
      isDisabled: config.isDisabled,
      toView: (attributes) =>
        h.button(
          [...attributes.button, h.Class(className(styles.base, styles.primary))],
          [config.label],
        ),
    },
    h,
  );

/** A round icon-only button; `label` is its accessible name and tooltip. */
export const iconButton = <Message>(
  config: Readonly<{
    label: string;
    icon: IconName;
    onClick: Message;
    isDisabled: boolean;
    variant: "Ghost" | "Send";
  }>,
  h: HtmlBuilder<Message>,
): Html =>
  Button.view(
    {
      onClick: config.onClick,
      isDisabled: config.isDisabled,
      toView: (attributes) =>
        h.button(
          [
            ...attributes.button,
            h.AriaLabel(config.label),
            h.Title(config.label),
            h.Class(
              className(
                styles.base,
                config.variant === "Send" ? styles.send : [styles.ghost, styles.iconOnly],
              ),
            ),
          ],
          [icon(config.icon, "Regular", h)],
        ),
    },
    h,
  );
