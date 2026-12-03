import * as stylex from "@stylexjs/stylex";
import type { Html } from "effect/ui/html";
import { className } from "./className.ts";
import { size } from "./tokens.stylex.ts";

const paths = {
  arrowUp: ["M12 19V5", "M5 12l7-7 7 7"],
  arrowLeft: ["M19 12H5", "M12 19l-7-7 7-7"],
  check: ["M5 12.5l4.5 4.5L19 7"],
  chevronDown: ["M7 10l5 5 5-5"],
  comment: ["M5 5h14v10H10l-5 4z"],
  stop: ["M7 7h10v10H7z"],
  plus: ["M12 5v14", "M5 12h14"],
  menu: ["M4 7h16", "M4 12h16", "M4 17h16"],
  close: ["M6 6l12 12", "M18 6L6 18"],
  newSession: ["M12 20h9", "M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"],
  retry: ["M20 11a8 8 0 1 0-2.3 5.7", "M20 4v7h-7"],
  home: ["M4 10.5L12 4l8 6.5V20H4z", "M10 20v-5h4v5"],
  page: ["M6 3h8l4 4v14H6z", "M14 3v4h4", "M9 12h6", "M9 16h6"],
  expand: ["M14 4h6v6", "M20 4l-7 7", "M10 20H4v-6", "M4 20l7-7"],
} as const;

export type IconName = keyof typeof paths;

const styles = stylex.create({
  icon: {
    flexShrink: 0,
  },
  regular: {
    height: size.icon,
    width: size.icon,
  },
  small: {
    height: size.iconSmall,
    width: size.iconSmall,
  },
});

const sizeStyle = { Regular: styles.regular, Small: styles.small } as const;

export type IconSize = keyof typeof sizeStyle;

export const Icon = <M>(
  h: Html.H<M>,
  options: { readonly name: IconName; readonly size: IconSize },
) =>
  h.svg
    .attrs({
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      "stroke-width": "2",
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
      "aria-hidden": "true",
    })
    .class(className(styles.icon, sizeStyle[options.size]))
    .children(paths[options.name].map((d) => h.path.attr("d", d)));
