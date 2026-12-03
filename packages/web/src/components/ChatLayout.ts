import * as stylex from "@stylexjs/stylex";
import type { Renderer, View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { className } from "./className.ts";
import { space, size } from "./tokens.stylex.ts";

const styles = stylex.create({
  page: {
    display: "flex",
    flexDirection: "column",
    flexGrow: 1,
    minHeight: space.none,
  },
  column: {
    marginInline: "auto",
    paddingInline: space.lg,
    boxSizing: "border-box",
    display: "flex",
    flexDirection: "column",
    maxWidth: size.readingColumn,
    width: size.full,
  },
  scroller: {
    flexGrow: 1,
    overflowY: "auto",
  },
  transcript: {
    gap: space.xl,
    paddingBottom: space.xl,
    paddingTop: space.sm,
  },
  footer: {
    gap: space.sm,
    flexShrink: 0,
    paddingBottom: space.lg,
  },
  centered: {
    paddingBlock: space.xxl,
    alignItems: "center",
    display: "flex",
    flexGrow: 1,
    justifyContent: "center",
    overflowY: "auto",
  },
});

export const DockedChat = <
  M,
  H extends View.Input<M, unknown>,
  T extends View.Children<M>,
  F extends View.Children<M>,
>(
  h: Html.H<M>,
  options: {
    readonly header: H;
    readonly transcript: T;
    readonly endRef: Renderer.Ref<HTMLDivElement>;
    readonly footer: F;
  },
) =>
  h.div
    .class(className(styles.page))
    .children(
      options.header,
      h.div
        .class(className(styles.scroller))
        .children(
          h.div
            .class(className(styles.column, styles.transcript))
            .children(options.transcript, h.div.ref(options.endRef)),
        ),
      h.div.class(className(styles.column, styles.footer)).children(options.footer),
    );

export const CenteredPage = <M, H extends View.Input<M, unknown>, C extends View.Input<M, unknown>>(
  h: Html.H<M>,
  options: { readonly header: H; readonly content: C },
) =>
  h.div
    .class(className(styles.page))
    .children(options.header, h.div.class(className(styles.centered)).children(options.content));
