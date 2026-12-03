import * as stylex from "@stylexjs/stylex";
import type { Html, HtmlBuilder } from "foldkit/html";
import { className } from "./class-name.ts";
import { crow } from "./crow.ts";
import { breakpoint, color, font, radius, size, space } from "./tokens.stylex.ts";

const styles = stylex.create({
  bar: {
    gap: space.xs,
    paddingInline: space.lg,
    alignItems: "center",
    display: "flex",
    minHeight: space.huge,
    minWidth: space.none,
  },
  home: {
    borderRadius: radius.md,
    gap: space.sm,
    paddingInline: space.xs,
    textDecoration: "none",
    alignItems: "center",
    color: color.text,
    display: "flex",
    flexShrink: 0,
    marginInlineEnd: { default: space.lg, [breakpoint.narrow]: space.sm },
    outlineColor: { default: null, ":focus-visible": color.focus },
    outlineStyle: { default: null, ":focus-visible": "solid" },
    outlineWidth: { default: null, ":focus-visible": size.focusRing },
    minHeight: size.control,
  },
  wordmark: {
    display: { default: "inline", [breakpoint.narrow]: "none" },
    fontSize: font.sizeLg,
    fontWeight: font.weightSemibold,
  },
  links: {
    gap: space.xxs,
    display: "flex",
    flexShrink: 0,
  },
  link: {
    borderRadius: radius.md,
    paddingInline: space.md,
    textDecoration: "none",
    alignItems: "center",
    backgroundColor: { default: color.transparent, ":hover": color.hover },
    color: { default: color.muted, ":hover": color.text },
    display: "flex",
    fontSize: font.sizeSm,
    fontWeight: font.weightMedium,
    outlineColor: { default: null, ":focus-visible": color.focus },
    outlineStyle: { default: null, ":focus-visible": "solid" },
    outlineWidth: { default: null, ":focus-visible": size.focusRing },
    minHeight: size.control,
  },
  current: {
    backgroundColor: color.hover,
    color: color.text,
  },
  /** A link the wordmark already covers on a narrow screen, such as Home. */
  wideOnly: {
    display: { default: "flex", [breakpoint.narrow]: "none" },
  },
  end: {
    gap: space.xs,
    alignItems: "center",
    display: "flex",
    justifyContent: "flex-end",
    marginInlineStart: "auto",
    minWidth: space.none,
  },
});

export type TopNavLink = Readonly<{
  id: string;
  label: string;
  href: string;
  isCurrent: boolean;
  /** Hidden on a narrow screen, where the crow beside the wordmark already leads there. */
  isWideOnly: boolean;
}>;

/**
 * The bar across the top of every page: the Caw crow and wordmark linking
 * home, a few links, and whatever sits at its end, such as the crew. On a
 * narrow screen the wordmark folds into the crow.
 */
export const topNav = <Message>(
  config: Readonly<{
    label: string;
    name: string;
    homeHref: string;
    links: ReadonlyArray<TopNavLink>;
    end: ReadonlyArray<Html>;
  }>,
  h: HtmlBuilder<Message>,
): Html =>
  h.header(
    [h.Class(className(styles.bar))],
    [
      h.a(
        [h.Href(config.homeHref), h.AriaLabel(config.name), h.Class(className(styles.home))],
        [
          crow({ ground: "Crimson", size: "Small", isCalling: false }, h),
          h.span([h.Class(className(styles.wordmark))], [config.name]),
        ],
      ),
      h.nav(
        [h.AriaLabel(config.label), h.Class(className(styles.links))],
        config.links.map((link) =>
          h.keyed("a")(
            link.id,
            [
              h.Href(link.href),
              ...(link.isCurrent ? [h.AriaCurrent("page")] : []),
              h.Class(
                className(
                  styles.link,
                  link.isCurrent && styles.current,
                  link.isWideOnly && styles.wideOnly,
                ),
              ),
            ],
            [link.label],
          ),
        ),
      ),
      h.div([h.Class(className(styles.end))], config.end),
    ],
  );
