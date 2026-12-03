import * as stylex from "@stylexjs/stylex";
import { Option } from "effect";
import type { Html } from "effect/ui/html";
import { Button as KitButton } from "effect/ui/kit";
import { className } from "./className.ts";
import type { IconName } from "./Icon.ts";
import { Icon } from "./Icon.ts";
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
    cursor: "pointer",
    display: "inline-flex",
    flexShrink: 0,
    fontFamily: font.sans,
    fontSize: font.sizeSm,
    fontWeight: font.weightMedium,
    justifyContent: "center",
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
  disabled: {
    cursor: "default",
    opacity: opacity.disabled,
  },
  primary: {
    backgroundColor: color.inverse,
    color: color.onInverse,
  },
  secondary: {
    backgroundColor: { default: color.raised, ":hover": color.selected },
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
  round: {
    borderRadius: radius.full,
    paddingInline: space.none,
    minWidth: size.control,
  },
  send: {
    backgroundColor: color.accent,
    color: color.onAccent,
  },
  sendDisabled: {
    backgroundColor: color.selected,
    color: color.faint,
    cursor: "default",
  },
  stop: {
    backgroundColor: color.inverse,
    color: color.onInverse,
  },
  link: {
    textDecoration: "none",
    boxSizing: "border-box",
  },
});

export type ButtonVariant = "Primary" | "Secondary" | "Ghost";

const variantStyle = {
  Primary: styles.primary,
  Secondary: styles.secondary,
  Ghost: styles.ghost,
} as const;

export const Button = <M>(
  h: Html.H<M>,
  options: {
    readonly label: string;
    readonly variant: ButtonVariant;
    readonly onPress: M;
    readonly isDisabled: boolean;
    readonly maybeIcon: Option.Option<IconName>;
    readonly isWide: boolean;
  },
) =>
  KitButton(h, {
    props: { disabled: options.isDisabled, focusableWhenDisabled: true },
    onPress: options.onPress,
  })
    .class(
      className(
        styles.base,
        variantStyle[options.variant],
        options.isWide && styles.wide,
        options.isDisabled && styles.disabled,
      ),
    )
    .children(
      Option.match(options.maybeIcon, {
        onNone: () => null,
        onSome: (name) => Icon(h, { name, size: "Small" }),
      }),
      options.label,
    );

export const SubmitButton = <M>(
  h: Html.H<M>,
  options: { readonly label: string; readonly isDisabled: boolean },
) =>
  KitButton(h, {
    props: { disabled: options.isDisabled, focusableWhenDisabled: true, type: "submit" },
  })
    .class(className(styles.base, styles.primary, options.isDisabled && styles.disabled))
    .children(options.label);

export type IconButtonVariant = "Ghost" | "Send" | "Stop";

const iconButtonStyle = (variant: IconButtonVariant, isDisabled: boolean) => {
  if (variant === "Ghost") {
    return [styles.ghost, styles.iconOnly, isDisabled && styles.disabled];
  }

  const round = [styles.round, variant === "Send" ? styles.send : styles.stop];

  if (!isDisabled) {
    return round;
  }

  return [...round, variant === "Send" ? styles.sendDisabled : styles.disabled];
};

export const IconButton = <M>(
  h: Html.H<M>,
  options: {
    readonly label: string;
    readonly icon: IconName;
    readonly onPress: M;
    readonly isDisabled: boolean;
    readonly variant: IconButtonVariant;
  },
) =>
  KitButton(h, {
    props: { disabled: options.isDisabled, focusableWhenDisabled: true },
    onPress: options.onPress,
  })
    .attrs({ "aria-label": options.label, title: options.label })
    .class(className(styles.base, ...iconButtonStyle(options.variant, options.isDisabled)))
    .children(Icon(h, { name: options.icon, size: "Regular" }));

export const IconLink = <M>(
  h: Html.H<M>,
  options: { readonly label: string; readonly icon: IconName; readonly href: string },
) =>
  h.a
    .attrs({ href: options.href, "aria-label": options.label, title: options.label })
    .class(className(styles.base, styles.ghost, styles.iconOnly, styles.link))
    .children(Icon(h, { name: options.icon, size: "Regular" }));

/** A link that looks like a `Button`, for an action that opens another page. */
export const ButtonLink = <M>(
  h: Html.H<M>,
  options: {
    readonly label: string;
    readonly variant: ButtonVariant;
    readonly href: string;
    readonly maybeIcon: Option.Option<IconName>;
  },
) =>
  h.a
    .attrs({ href: options.href })
    .class(className(styles.base, variantStyle[options.variant], styles.link))
    .children(
      Option.match(options.maybeIcon, {
        onNone: () => null,
        onSome: (name) => Icon(h, { name, size: "Small" }),
      }),
      options.label,
    );
