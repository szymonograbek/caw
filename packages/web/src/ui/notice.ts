import * as stylex from "@stylexjs/stylex";
import type { Html, HtmlBuilder } from "foldkit/html";
import { iconButton } from "./button.ts";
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
