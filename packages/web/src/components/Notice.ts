import * as stylex from "@stylexjs/stylex";
import { Option } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { Button, IconButton } from "./Button.ts";
import { className } from "./className.ts";
import { color, font, radius, size, space } from "./tokens.stylex.ts";

const styles = stylex.create({
  notice: {
    borderColor: color.border,
    borderRadius: radius.lg,
    borderStyle: "solid",
    borderWidth: size.hairline,
    gap: space.sm,
    paddingBlock: space.xs,
    alignItems: "center",
    color: color.text,
    display: "flex",
    fontSize: font.sizeSm,
    paddingInlineEnd: space.xs,
    paddingInlineStart: space.md,
  },
  problem: {
    backgroundColor: color.dangerSurface,
    color: color.danger,
  },
  text: {
    margin: space.none,
    flexGrow: 1,
    overflowWrap: "anywhere",
  },
  withNotice: {
    gap: space.sm,
    display: "flex",
    flexDirection: "column",
    maxWidth: size.dialog,
    minWidth: space.none,
  },
  start: {
    alignItems: "flex-start",
  },
  center: {
    alignItems: "center",
  },
  end: {
    alignItems: "flex-end",
  },
});

export type NoticeTone = "Info" | "Problem";

const roleOf = { Info: "status", Problem: "alert" } as const;

const noticeBox = <M, A extends View.Input<M, unknown>>(
  h: Html.H<M>,
  options: { readonly text: string; readonly tone: NoticeTone; readonly action: A },
) =>
  h.div
    .attrs({ role: roleOf[options.tone] })
    .class(className(styles.notice, options.tone === "Problem" && styles.problem))
    .children(h.p.class(className(styles.text)).children(options.text), options.action);

export const Notice = <M>(
  h: Html.H<M>,
  options: {
    readonly text: string;
    readonly tone: NoticeTone;
    readonly dismissLabel: string;
    readonly onDismiss: M;
  },
) =>
  noticeBox(h, {
    text: options.text,
    tone: options.tone,
    action: IconButton(h, {
      label: options.dismissLabel,
      icon: "close",
      onPress: options.onDismiss,
      isDisabled: false,
      variant: "Ghost",
    }),
  });

export const ActionNotice = <M>(
  h: Html.H<M>,
  options: {
    readonly text: string;
    readonly tone: NoticeTone;
    readonly actionLabel: string;
    readonly onAction: M;
  },
) =>
  noticeBox(h, {
    text: options.text,
    tone: options.tone,
    action: Button(h, {
      label: options.actionLabel,
      variant: "Ghost",
      onPress: options.onAction,
      isDisabled: false,
      maybeIcon: Option.some("retry"),
      isWide: false,
    }),
  });

export type NoticeAlign = "Start" | "Center" | "End";

const alignStyle = { Start: styles.start, Center: styles.center, End: styles.end } as const;

/** An action with the notice about its last attempt, if any, right under it. */
export const ActionWithNotice = <
  M,
  A extends View.Input<M, unknown>,
  N extends View.Input<M, unknown>,
>(
  h: Html.H<M>,
  options: { readonly action: A; readonly notice: N; readonly align: NoticeAlign },
) =>
  h.div
    .class(className(styles.withNotice, alignStyle[options.align]))
    .children(options.action, options.notice);
