import * as stylex from "@stylexjs/stylex";
import type { Dialog } from "@foldkit/ui";
import type { Html, HtmlBuilder } from "foldkit/html";
import { className } from "./class-name.ts";
import { color, font, layer, radius, shadow, size, space } from "./tokens.stylex.ts";

const styles = stylex.create({
  dialog: {
    margin: space.none,
    padding: space.none,
    borderStyle: "none",
    backgroundColor: color.transparent,
    color: color.text,
    fontFamily: font.sans,
    zIndex: layer.dialog,
    height: size.full,
    maxHeight: size.full,
    maxWidth: size.full,
    width: size.full,
    "::backdrop": { backgroundColor: color.transparent },
  },
  open: {
    alignItems: "center",
    display: "flex",
    justifyContent: "center",
  },
  backdrop: {
    inset: space.none,
    backgroundColor: color.overlay,
    position: "fixed",
  },
  panel: {
    padding: space.xl,
    borderColor: color.border,
    borderRadius: radius.lg,
    borderStyle: "solid",
    borderWidth: size.hairline,
    gap: space.lg,
    marginInline: space.lg,
    backgroundColor: color.surface,
    boxShadow: shadow.dialog,
    boxSizing: "border-box",
    display: "flex",
    flexDirection: "column",
    position: "relative",
    maxWidth: size.dialog,
    width: size.full,
  },
  title: {
    margin: space.none,
    fontSize: font.sizeLg,
    fontWeight: font.weightSemibold,
  },
  description: {
    margin: space.none,
    color: color.muted,
    fontSize: font.sizeSm,
    lineHeight: font.lineBody,
  },
});

/** The frame inside a `Dialog`: backdrop, panel, title and description, then `content`. */
export const dialogPanel = <Message>(
  render: Dialog.RenderInfo,
  config: Readonly<{ title: string; description: string; content: ReadonlyArray<Html | string> }>,
  h: HtmlBuilder<Message>,
): Html =>
  h.dialog(
    [...render.dialog, h.Class(className(styles.dialog, render.isVisible && styles.open))],
    render.isVisible
      ? [
          h.div([...render.backdrop, h.Class(className(styles.backdrop))]),
          h.div(
            [...render.panel, h.Class(className(styles.panel))],
            [
              h.h2([...render.title, h.Class(className(styles.title))], [config.title]),
              h.p(
                [...render.description, h.Class(className(styles.description))],
                [config.description],
              ),
              ...config.content,
            ],
          ),
        ]
      : [],
  );
