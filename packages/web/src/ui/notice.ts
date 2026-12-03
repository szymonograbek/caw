import * as stylex from "@stylexjs/stylex";
import { Option } from "effect";
import type { Html, HtmlBuilder } from "foldkit/html";
import { button, iconButton } from "./button.ts";
import { className } from "./class-name.ts";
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
});

export type NoticeTone = "Info" | "Problem";

/** A short message above the composer that the person dismisses. */
export const notice = <Message>(
  config: Readonly<{
    text: string;
    tone: NoticeTone;
    dismissLabel: string;
    onDismiss: Message;
  }>,
  h: HtmlBuilder<Message>,
): Html =>
  h.div(
    [
      h.Role(config.tone === "Problem" ? "alert" : "status"),
      h.Class(className(styles.notice, config.tone === "Problem" && styles.problem)),
    ],
    [
      h.p([h.Class(className(styles.text))], [config.text]),
      iconButton(
        {
          label: config.dismissLabel,
          icon: "close",
          onClick: config.onDismiss,
          isDisabled: false,
          variant: "Ghost",
        },
        h,
      ),
    ],
  );

/** A short message with one thing to do about it, such as trying again; it stays until that is done. */
export const actionNotice = <Message>(
  config: Readonly<{
    text: string;
    tone: NoticeTone;
    actionLabel: string;
    onAction: Message;
  }>,
  h: HtmlBuilder<Message>,
): Html =>
  h.div(
    [
      h.Role(config.tone === "Problem" ? "alert" : "status"),
      h.Class(className(styles.notice, config.tone === "Problem" && styles.problem)),
    ],
    [
      h.p([h.Class(className(styles.text))], [config.text]),
      button(
        {
          label: config.actionLabel,
          variant: "Ghost",
          onClick: config.onAction,
          isDisabled: false,
          maybeIcon: Option.some("retry"),
          isWide: false,
        },
        h,
      ),
    ],
  );
