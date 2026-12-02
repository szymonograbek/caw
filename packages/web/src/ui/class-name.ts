import * as stylex from "@stylexjs/stylex";

/** The class names for `h.Class`; views take class names, so dynamic StyleX values are not used. */
export const className = (...styles: ReadonlyArray<stylex.StyleXStyles>) =>
  stylex.props(...styles).className ?? "";
