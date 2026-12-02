import * as stylex from "@stylexjs/stylex";
import type { Html, HtmlBuilder } from "foldkit/html";
import { className } from "./class-name.ts";
import { color, font, size, space } from "./tokens.stylex.ts";

const styles = stylex.create({
  hero: {
    gap: space.lg,
    marginInline: "auto",
    paddingInline: space.lg,
    alignItems: "center",
    boxSizing: "border-box",
    display: "flex",
    flexDirection: "column",
    textAlign: "center",
    maxWidth: size.readingColumn,
    width: size.full,
  },
  title: {
    margin: space.none,
    color: color.text,
    fontSize: font.sizeXxl,
    fontWeight: font.weightSemibold,
    lineHeight: font.lineTight,
    overflowWrap: "anywhere",
  },
  subtitle: {
    margin: space.none,
    color: color.muted,
    fontSize: font.sizeMd,
    lineHeight: font.lineBody,
  },
  content: {
    gap: space.md,
    alignItems: "center",
    boxSizing: "border-box",
    display: "flex",
    flexDirection: "column",
    marginTop: space.lg,
    width: size.full,
  },
});

/** The centered welcome under the page's title bar: a picture, a heading, a line under it, then what to do next. */
export const hero = <Message>(
  config: Readonly<{
    art: Html;
    title: string;
    subtitle: string;
    content: ReadonlyArray<Html | string>;
  }>,
  h: HtmlBuilder<Message>,
): Html =>
  h.section(
    [h.Class(className(styles.hero))],
    [
      config.art,
      h.h2([h.Class(className(styles.title))], [config.title]),
      h.p([h.Class(className(styles.subtitle))], [config.subtitle]),
      h.div([h.Class(className(styles.content))], config.content),
    ],
  );
