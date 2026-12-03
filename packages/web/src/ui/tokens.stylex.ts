import * as stylex from "@stylexjs/stylex";

export const color = stylex.defineVars({
  // Greys lean toward the crow's crimson (hue 30) so the neutrals and the brand read as one.
  page: "light-dark(oklch(0.99 0.003 30), oklch(0.185 0.006 30))",
  /** A deeper ground for what sits beside or over the page: the chat sheet, an activity line. */
  sheet: "light-dark(oklch(0.965 0.005 30), oklch(0.155 0.006 30))",
  surface: "light-dark(oklch(1 0 0), oklch(0.24 0.008 30))",
  raised: "light-dark(oklch(0.94 0.006 30), oklch(0.24 0.008 30))",
  hover: "light-dark(oklch(0.945 0.006 30), oklch(0.21 0.007 30))",
  selected: "light-dark(oklch(0.925 0.007 30), oklch(0.26 0.009 30))",
  code: "light-dark(oklch(0.97 0.004 30), oklch(0.155 0.006 30))",
  border: "light-dark(oklch(0.9 0.006 30), oklch(0.28 0.008 30))",
  borderStrong: "light-dark(oklch(0.8 0.008 30), oklch(0.38 0.01 30))",
  text: "light-dark(oklch(0.21 0.01 25), oklch(0.95 0.006 60))",
  muted: "light-dark(oklch(0.46 0.012 30), oklch(0.74 0.01 40))",
  faint: "light-dark(oklch(0.55 0.012 30), oklch(0.62 0.01 40))",
  inverse: "light-dark(oklch(0.21 0.01 25), oklch(0.95 0.006 60))",
  onInverse: "light-dark(oklch(0.99 0.003 30), oklch(0.185 0.006 30))",
  /** The crimson of the Caw crow: Send, and the agent at work. */
  accent: "#d31f2e",
  onAccent: "oklch(0.99 0.005 30)",
  danger: "light-dark(#b42318, #ff7a70)",
  dangerSurface: "light-dark(#fdecea, #2a1513)",
  overlay: "light-dark(rgb(0 0 0 / 0.32), rgb(0 0 0 / 0.64))",
  focus: "light-dark(oklch(0.52 0.19 25), oklch(0.76 0.13 25))",
  /** Text a comment is on, marked in amber like a highlighter; stronger for the thread in view. */
  highlight: "light-dark(oklch(0.95 0.06 90), oklch(0.32 0.05 85))",
  highlightSelected: "light-dark(oklch(0.88 0.12 88), oklch(0.42 0.08 85))",
  highlightEdge: "light-dark(oklch(0.78 0.14 80), oklch(0.62 0.11 80))",
  transparent: "transparent",
});

/** The crow mark: its body, the sheen on its head and beak, its eye, and the grounds an Agent's crow stands on. */
export const crowColor = stylex.defineVars({
  body: "#120b0c",
  sheen: "#3a2629",
  eye: "#f6e7dc",
  crimson: "#d31f2e",
  pine: "#2f6f5e",
  ochre: "#c98a1b",
  cobalt: "#3b5bb5",
  plum: "#7a3b78",
  teal: "#2a7f8f",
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
  /** The chat sheet beside the page. */
  chatPanel: "440px",
  /** The narrowest a placeholder tile or a menu gets. */
  tileMin: "168px",
  tileMinHeight: "88px",
  progressTrack: "8px",
  editorMinHeight: "40vh",
  dialog: "440px",
  icon: "20px",
  iconSmall: "16px",
  crowSmall: "28px",
  crowLarge: "72px",
  /** Agents on a Page: four small crows, each after the first tucked under the one before. */
  avatarStack: "88px",
  avatarOverlap: "-8px",
  liveRing: "1.5px",
  liveRingInset: "-1.5px",
  /** The comments beside a Page on a wide screen. */
  commentRail: "320px",
  /** How many lines of a quote an unpicked comment thread shows. */
  quoteLines: "3",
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
  sans: '"Hanken Grotesk Variable", ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif, "Apple Color Emoji", "Segoe UI Emoji"',
  mono: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace',
  sizeInlineCode: "0.9em",
  sizeXs: "13px",
  sizeSm: "14px",
  sizeMd: "16px",
  sizeLg: "18px",
  sizeXl: "24px",
  sizeXxl: "30px",
  /** The title of a page with no bar, such as Home. */
  sizeDisplay: "36px",
  lineDisplay: "1.1",
  lineTight: "1.3",
  lineBody: "1.6",
  weightRegular: "400",
  weightMedium: "500",
  weightSemibold: "600",
  weightBold: "700",
  trackingDisplay: "-0.02em",
});

export const shadow = stylex.defineVars({
  composer: "light-dark(0 2px 16px rgb(0 0 0 / 0.06), 0 8px 32px rgb(0 0 0 / 0.5))",
  dialog: "light-dark(0 12px 48px rgb(0 0 0 / 0.16), 0 16px 64px rgb(0 0 0 / 0.7))",
  /** The chat sheet, lifted off the page beside it. */
  sheet: "light-dark(-8px 0 32px rgb(0 0 0 / 0.08), -12px 0 40px rgb(0 0 0 / 0.45))",
  none: "none",
});

export const motion = stylex.defineVars({
  fast: "120ms",
  /** The chat sheet sliding in beside the page. */
  sheet: "200ms",
  /** How long a load may take before its placeholder shows; a local load is usually done well within it. */
  grace: "300ms",
  call: "1.6s",
  /** One breath of the ring around an Agent that is on a Page. */
  breathe: "2.4s",
  ease: "cubic-bezier(0.2, 0, 0, 1)",
});

export const layer = stylex.defineConsts({
  sheet: 20,
  /** Suggestions that open over the text being written, such as the editor's mentions. */
  popover: 30,
  dialog: 40,
});

export const opacity = stylex.defineVars({
  hidden: "0",
  disabled: "0.4",
  dim: "0.3",
  full: "1",
});

export const breakpoint = stylex.defineConsts({
  narrow: "@media (max-width: 860px)",
  /** Below this, Home stacks the Main Agent's chat under the Dashboard. */
  stacked: "@media (max-width: 1180px)",
});
