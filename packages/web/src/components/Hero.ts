import * as stylex from "@stylexjs/stylex";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { className } from "./className.ts";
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

export const Hero = <M, A extends View.Input<M, unknown>, C extends View.Children<M>>(
  h: Html.H<M>,
  options: {
    readonly art: A;
    readonly title: string;
    readonly subtitle: string;
    readonly content: C;
  },
) =>
  h.section
    .class(className(styles.hero))
    .children(
      options.art,
      h.h2.class(className(styles.title)).children(options.title),
      h.p.class(className(styles.subtitle)).children(options.subtitle),
      h.div.class(className(styles.content)).children(options.content),
    );
