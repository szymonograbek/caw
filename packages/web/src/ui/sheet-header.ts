import * as stylex from "@stylexjs/stylex";
import { Option } from "effect";
import type { Html, HtmlBuilder } from "foldkit/html";
import { className } from "./class-name.ts";
import { color, font, space } from "./tokens.stylex.ts";

const styles = stylex.create({
  bar: {
    gap: space.md,
    paddingBlock: space.md,
    alignItems: "center",
    display: "flex",
    flexShrink: 0,
    paddingInlineEnd: space.md,
    paddingInlineStart: space.lg,
  },
  text: {
    display: "flex",
    flexDirection: "column",
    flexGrow: 1,
    minWidth: space.none,
  },
  title: {
    margin: space.none,
    overflow: "hidden",
    fontSize: font.sizeMd,
    fontWeight: font.weightSemibold,
    lineHeight: font.lineTight,
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  subtitle: {
    margin: space.none,
    overflow: "hidden",
    color: color.muted,
    fontSize: font.sizeSm,
    lineHeight: font.lineTight,
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  status: {
    color: color.muted,
    flexShrink: 0,
    fontSize: font.sizeXs,
  },
  actions: {
    gap: space.xxs,
    display: "flex",
    flexShrink: 0,
  },
});

/**
 * The head of a sheet that opens over a page: who or what it is (a face, a
 * title and one line under it), a status, then its actions such as close.
 */
export const sheetHeader = <Message>(
  config: Readonly<{
    face: Html;
    title: string;
    maybeSubtitle: Option.Option<string>;
    maybeStatus: Option.Option<string>;
    actions: ReadonlyArray<Html>;
  }>,
  h: HtmlBuilder<Message>,
): Html =>
  h.header(
    [h.Class(className(styles.bar))],
    [
      config.face,
      h.div(
        [h.Class(className(styles.text))],
        [
          h.h2([h.Title(config.title), h.Class(className(styles.title))], [config.title]),
          ...Option.match(config.maybeSubtitle, {
            onNone: () => [],
            onSome: (subtitle) => [
              h.p([h.Title(subtitle), h.Class(className(styles.subtitle))], [subtitle]),
            ],
          }),
        ],
      ),
      ...Option.match(config.maybeStatus, {
        onNone: () => [],
        onSome: (status) => [h.p([h.Role("status"), h.Class(className(styles.status))], [status])],
      }),
      h.div([h.Class(className(styles.actions))], config.actions),
    ],
  );
