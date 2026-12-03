import * as stylex from "@stylexjs/stylex";

export const className = (...styles: ReadonlyArray<stylex.StyleXStyles>) =>
  stylex.props(...styles).className ?? "";
