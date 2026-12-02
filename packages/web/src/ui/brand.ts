import * as stylex from "@stylexjs/stylex";
import type { Html, HtmlBuilder } from "foldkit/html";
import { className } from "./class-name.ts";
import { breakpoint, color, font, size, space } from "./tokens.stylex.ts";

const styles = stylex.create({
  row: {
    gap: space.sm,
    paddingInline: space.xs,
    alignItems: "center",
    display: "flex",
    minHeight: size.control,
  },
  link: {
    gap: space.sm,
    textDecoration: "none",
    alignItems: "center",
    color: color.text,
    display: "flex",
    flexGrow: 1,
  },
  logo: {
    imageRendering: "pixelated",
    height: size.logo,
    width: size.logo,
  },
  wordmark: {
    fontSize: font.sizeLg,
    fontWeight: font.weightSemibold,
  },
  narrowOnly: {
    display: { default: "none", [breakpoint.narrow]: "flex" },
  },
});

/** The Caw icon and wordmark, linking home, with an action shown only on narrow screens. */
export const brand = <Message>(
  config: Readonly<{ name: string; homeHref: string; narrowAction: Html }>,
  h: HtmlBuilder<Message>,
): Html =>
  h.div(
    [h.Class(className(styles.row))],
    [
      h.a(
        [h.Href(config.homeHref), h.Class(className(styles.link))],
        [
          h.img([h.Src("/icon.svg"), h.Alt(""), h.Class(className(styles.logo))]),
          h.span([h.Class(className(styles.wordmark))], [config.name]),
        ],
      ),
      h.div([h.Class(className(styles.narrowOnly))], [config.narrowAction]),
    ],
  );
