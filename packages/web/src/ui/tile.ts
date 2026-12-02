import * as stylex from "@stylexjs/stylex";
import { Option } from "effect";
import type { Html, HtmlBuilder } from "foldkit/html";
import { className } from "./class-name.ts";
import { icon } from "./icon.ts";
import { color, font, radius, size, space } from "./tokens.stylex.ts";

const styles = stylex.create({
  tile: {
    padding: space.lg,
    borderColor: color.border,
    borderRadius: radius.lg,
    borderStyle: "solid",
    borderWidth: size.hairline,
    gap: space.xs,
    backgroundColor: color.surface,
    boxSizing: "border-box",
    display: "flex",
    flexDirection: "column",
    minHeight: size.tileMinHeight,
    minWidth: space.none,
  },
  label: {
    margin: space.none,
    color: color.muted,
    fontSize: font.sizeSm,
    lineHeight: font.lineTight,
    overflowWrap: "anywhere",
  },
  value: {
    margin: space.none,
    color: color.text,
    fontSize: font.sizeXl,
    fontVariantNumeric: "tabular-nums",
    fontWeight: font.weightSemibold,
    lineHeight: font.lineTight,
    overflowWrap: "anywhere",
  },
  hint: {
    margin: space.none,
    color: color.faint,
    fontSize: font.sizeXs,
    lineHeight: font.lineTight,
    overflowWrap: "anywhere",
  },
  list: {
    margin: space.none,
    gap: space.xs,
    display: "flex",
    flexDirection: "column",
    fontSize: font.sizeSm,
    lineHeight: font.lineBody,
    overflowWrap: "anywhere",
    paddingInlineStart: space.lg,
  },
  link: {
    gap: space.sm,
    textDecoration: "none",
    alignItems: "center",
    backgroundColor: { default: color.surface, ":hover": color.hover },
    color: color.text,
    flexDirection: "row",
    fontSize: font.sizeMd,
    fontWeight: font.weightMedium,
    outlineColor: { default: null, ":focus-visible": color.focus },
    outlineStyle: { default: null, ":focus-visible": "solid" },
    outlineWidth: { default: null, ":focus-visible": size.focusRing },
  },
  linkLabel: {
    overflowWrap: "anywhere",
  },
});

/** One value with its label, such as "Budget" over "2000 PLN", and an optional line under it. */
export const metricTile = <Message>(
  config: Readonly<{ label: string; value: string; maybeHint: Option.Option<string> }>,
  h: HtmlBuilder<Message>,
): Html =>
  h.div(
    [h.Class(className(styles.tile))],
    [
      h.p([h.Class(className(styles.label))], [config.label]),
      h.p([h.Class(className(styles.value))], [config.value]),
      ...Option.match(config.maybeHint, {
        onNone: () => [],
        onSome: (hint) => [h.p([h.Class(className(styles.hint))], [hint])],
      }),
    ],
  );

/** A titled list of short lines. */
export const listTile = <Message>(
  config: Readonly<{ title: string; items: ReadonlyArray<{ id: string; text: string }> }>,
  h: HtmlBuilder<Message>,
): Html =>
  h.div(
    [h.Class(className(styles.tile))],
    [
      h.h3([h.Class(className(styles.label))], [config.title]),
      h.ul(
        [h.Class(className(styles.list))],
        config.items.map((item) => h.keyed("li")(item.id, [], [item.text])),
      ),
    ],
  );

/** A tile that opens another page of the app. */
export const linkTile = <Message>(
  config: Readonly<{ label: string; href: string }>,
  h: HtmlBuilder<Message>,
): Html =>
  h.a(
    [h.Href(config.href), h.Class(className(styles.tile, styles.link))],
    [icon("page", "Regular", h), h.span([h.Class(className(styles.linkLabel))], [config.label])],
  );

/** A tile around free content, such as Markdown prose. */
export const contentTile = <Message>(content: Html, h: HtmlBuilder<Message>): Html =>
  h.div([h.Class(className(styles.tile))], [content]);
