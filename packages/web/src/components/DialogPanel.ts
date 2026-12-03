import * as stylex from "@stylexjs/stylex";
import { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import type { DialogDismissReason } from "effect/ui/kit";
import { Dialog } from "effect/ui/kit";
import { className } from "./className.ts";
import { color, font, radius, shadow, size, space } from "./tokens.stylex.ts";

const styles = stylex.create({
  backdrop: {
    inset: space.none,
    backgroundColor: color.overlay,
    position: "fixed",
  },
  viewport: {
    inset: space.none,
    alignItems: "center",
    color: color.text,
    display: "flex",
    fontFamily: font.sans,
    justifyContent: "center",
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

export const DialogPanel = <M, C extends View.Children<M>>(
  h: Html.H<M>,
  options: {
    readonly title: string;
    readonly description: string;
    readonly content: C;
    readonly onRequestClose: (reason: DialogDismissReason) => M;
  },
) =>
  Dialog(h, {
    props: { open: true },
    onEmit: {
      RequestedOpen: () => undefined,
      RequestedClose: ({ reason }) => options.onRequestClose(reason),
      Settled: () => undefined,
    },
    view: (dialog) =>
      dialog
        .portal(h.div)
        ?.children(
          dialog.backdrop(h.div.class(className(styles.backdrop))),
          dialog
            .viewport(h.div.class(className(styles.viewport)))
            .children(
              dialog
                .popup(h.div.class(className(styles.panel)))
                .children(
                  dialog.title(h.h2.class(className(styles.title))).children(options.title),
                  dialog
                    .description(h.p.class(className(styles.description)))
                    .children(options.description),
                  options.content,
                ),
            ),
        ) ?? View.text(""),
  });
