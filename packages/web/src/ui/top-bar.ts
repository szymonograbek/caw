import * as stylex from "@stylexjs/stylex";
import { Option } from "effect";
import type { Html, HtmlBuilder } from "foldkit/html";
import { className } from "./class-name.ts";
import { breakpoint, color, font, radius, size, space } from "./tokens.stylex.ts";

const styles = stylex.create({
  bar: {
    gap: space.sm,
    paddingInline: space.lg,
    alignItems: "center",
    display: "flex",
    flexShrink: 0,
    minHeight: space.huge,
  },
  narrowOnly: {
    display: { default: "none", [breakpoint.narrow]: "flex" },
  },
  title: {
    margin: space.none,
    overflow: "hidden",
    flexGrow: 1,
    fontSize: font.sizeMd,
    fontWeight: font.weightMedium,
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    minWidth: space.none,
  },
  status: {
    gap: space.xs,
    alignItems: "center",
    color: color.muted,
    display: "flex",
    flexShrink: 0,
    fontSize: font.sizeXs,
  },
  statusDot: {
    borderRadius: radius.full,
    backgroundColor: color.danger,
    height: size.dot,
    width: size.dot,
  },
});

/** The bar above a page: a narrow-screen menu action, the page title, a status, then actions. */
export const topBar = <Message>(
  config: Readonly<{
    narrowAction: Html;
    title: string;
    maybeStatus: Option.Option<string>;
    actions: ReadonlyArray<Html>;
  }>,
  h: HtmlBuilder<Message>,
): Html =>
  h.header(
    [h.Class(className(styles.bar))],
    [
      h.div([h.Class(className(styles.narrowOnly))], [config.narrowAction]),
      h.h1([h.Title(config.title), h.Class(className(styles.title))], [config.title]),
      ...Option.match(config.maybeStatus, {
        onNone: () => [],
        onSome: (status) => [
          h.p(
            [h.Role("status"), h.Class(className(styles.status))],
            [h.span([h.Class(className(styles.statusDot))]), status],
          ),
        ],
      }),
      ...config.actions,
    ],
  );
