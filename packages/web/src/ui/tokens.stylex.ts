import * as stylex from "@stylexjs/stylex";

export const color = stylex.defineVars({
  page: "light-dark(#ffffff, #0a0a0a)",
  sidebar: "light-dark(#f6f6f6, #111111)",
  surface: "light-dark(#ffffff, #1a1a1a)",
  raised: "light-dark(#efefef, #262626)",
  hover: "light-dark(#ebebeb, #1f1f1f)",
  selected: "light-dark(#e4e4e4, #232323)",
  code: "light-dark(#f5f5f5, #141414)",
  border: "light-dark(#e3e3e3, #262626)",
  borderStrong: "light-dark(#cfcfcf, #3a3a3a)",
  text: "light-dark(#0d0d0d, #f2f2f2)",
  muted: "light-dark(#6b6b6b, #8a8a8a)",
  faint: "light-dark(#9a9a9a, #5c5c5c)",
  inverse: "light-dark(#0d0d0d, #ffffff)",
  onInverse: "light-dark(#ffffff, #0d0d0d)",
  danger: "light-dark(#b42318, #ff7a70)",
  dangerSurface: "light-dark(#fdecea, #2a1513)",
  overlay: "light-dark(rgb(0 0 0 / 0.32), rgb(0 0 0 / 0.64))",
  focus: "light-dark(#3b82f6, #7aa7ff)",
  transparent: "transparent",
});

export const space = stylex.defineVars({
  none: "0",
  xxs: "2px",
  xs: "4px",
  sm: "8px",
  md: "12px",
  lg: "16px",
  xl: "24px",
  xxl: "32px",
  xxxl: "48px",
  huge: "72px",
});

export const size = stylex.defineVars({
  readingColumn: "768px",
  bubble: "85%",
  sidebar: "264px",
  dialog: "440px",
  icon: "20px",
  iconSmall: "16px",
  logo: "28px",
  heroLogo: "56px",
  control: "36px",
  composerMaxHeight: "40vh",
  composerMinHeight: "24px",
  dot: "6px",
  hairline: "1px",
  focusRing: "2px",
  full: "100%",
  viewportHeight: "100dvh",
});

export const radius = stylex.defineVars({
  sm: "6px",
  md: "10px",
  lg: "14px",
  bubble: "20px",
  composer: "24px",
  full: "9999px",
});

export const font = stylex.defineVars({
  sans: 'Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif, "Apple Color Emoji", "Segoe UI Emoji"',
  mono: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace',
  sizeInlineCode: "0.9em",
  sizeXs: "12px",
  sizeSm: "13px",
  sizeMd: "15px",
  sizeLg: "17px",
  sizeXl: "22px",
  sizeXxl: "28px",
  lineTight: "1.3",
  lineBody: "1.65",
  weightRegular: "400",
  weightMedium: "500",
  weightSemibold: "600",
});

export const shadow = stylex.defineVars({
  composer: "light-dark(0 2px 16px rgb(0 0 0 / 0.06), 0 8px 32px rgb(0 0 0 / 0.5))",
  dialog: "light-dark(0 12px 48px rgb(0 0 0 / 0.16), 0 16px 64px rgb(0 0 0 / 0.7))",
  none: "none",
});

export const motion = stylex.defineVars({
  fast: "120ms",
  slow: "1.2s",
  staggerSecond: "0.15s",
  staggerThird: "0.3s",
  ease: "cubic-bezier(0.2, 0, 0, 1)",
});

export const layer = stylex.defineConsts({
  sidebar: 20,
  dialog: 40,
});

export const opacity = stylex.defineVars({
  disabled: "0.4",
  dim: "0.3",
  full: "1",
});

export const breakpoint = stylex.defineConsts({
  narrow: "@media (max-width: 860px)",
});
