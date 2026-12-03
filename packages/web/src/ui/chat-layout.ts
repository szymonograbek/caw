import * as stylex from "@stylexjs/stylex";
import { Option } from "effect";
import type { Html, HtmlBuilder } from "foldkit/html";
import { className } from "./class-name.ts";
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

/**
 * A conversation page: the header, the transcript scrolling in a centered
 * column and ending at `endId` (the scroll target for the newest message),
 * then the footer docked under it.
 */
export const dockedChat = <Message>(
  config: Readonly<{
    header: Html;
    transcript: ReadonlyArray<Html | string>;
    endId: string;
    footer: ReadonlyArray<Html | string>;
  }>,
  h: HtmlBuilder<Message>,
): Html =>
  h.div(
    [h.Class(className(styles.page))],
    [
      config.header,
      h.div(
        [h.Class(className(styles.scroller))],
        [
          h.div(
            [h.Class(className(styles.column, styles.transcript))],
            [...config.transcript, h.div([h.Id(config.endId)])],
          ),
        ],
      ),
      h.div([h.Class(className(styles.column, styles.footer))], config.footer),
    ],
  );

/** A page with nothing to scroll: its header, if it has one, then `content` in the middle. */
export const centeredPage = <Message>(
  config: Readonly<{ maybeHeader: Option.Option<Html>; content: Html }>,
  h: HtmlBuilder<Message>,
): Html =>
  h.div(
    [h.Class(className(styles.page))],
    [
      ...Option.toArray(config.maybeHeader),
      h.div([h.Class(className(styles.centered))], [config.content]),
    ],
  );
