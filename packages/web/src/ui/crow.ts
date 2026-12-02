import * as stylex from "@stylexjs/stylex";
import type { Html, HtmlBuilder } from "foldkit/html";
import { className } from "./class-name.ts";
import { crowColor, motion, opacity, size } from "./tokens.stylex.ts";

/**
 * The Caw crow from `assets/icon.svg`, one character per pixel: `G` ground,
 * `K` body, `D` sheen, `E` eye, `.` none. `CALLING` opens the beak.
 */
const RESTING = [
  ".GGGGGGGGGGGGGG.",
  "GGGGGGGGGGGGGGGG",
  "GGGGGGKKKKGGGGGG",
  "GGGGKKDDDKKKGGGG",
  "GGGKKKKKKEKKKGGG",
  "GGGKKKKKKKKDDDGG",
  "GGKKKKKKKKKKKKKG",
  "GGKKKKKKKKKKKGGG",
  "GGKKKKKKKKKGGGGG",
  "GGKKKKKKKKGGGGGG",
  "GKKKKKKKKKGGGGGG",
  "GKKKKKKKKKKGGGGG",
  "KKKKKKKKKKKGGGGG",
  "KKKKKKKKKKKKGGGG",
  "KKKKKKKKKKKKKGGG",
  ".KKKKKKKKKKKKKG.",
];

const CALLING = [
  ...RESTING.slice(0, 5),
  "GGGKKKKKKKKDDDDG",
  "GGKKKKKKKKKGGGGG",
  ...RESTING.slice(7),
];

type Ink = "G" | "K" | "D" | "E";

const inks: ReadonlyArray<Ink> = ["G", "K", "D", "E"];

/** Every pixel as `x,y,ink`; the rows are ASCII, so splitting them per character is exact. */
const pixelsOf = (rows: ReadonlyArray<string>) =>
  new Set(rows.flatMap((row, y) => row.split("").map((ink, x) => `${x},${y},${ink}`)));

const resting = pixelsOf(RESTING);
const calling = pixelsOf(CALLING);

const squareOf = (pixel: string) => {
  const [x, y] = pixel.split(",");

  return `M${x} ${y}h1v1h-1z`;
};

/** One path per ink, each pixel a unit square, so a crow is a handful of nodes. */
const pathsOf = (pixels: ReadonlyArray<string>) =>
  inks.flatMap((ink) => {
    const d = pixels
      .values()
      .filter((pixel) => pixel.endsWith(`,${ink}`))
      .map(squareOf)
      .toArray()
      .join("");

    return d.length > 0 ? [{ ink, d }] : [];
  });

const shared = pathsOf([...resting].filter((pixel) => calling.has(pixel)));
const restingOnly = pathsOf([...resting].filter((pixel) => !calling.has(pixel)));
const callingOnly = pathsOf([...calling].filter((pixel) => !resting.has(pixel)));

const call = stylex.keyframes({
  "0%, 60%": { opacity: opacity.full },
  "61%, 100%": { opacity: opacity.hidden },
});

const answer = stylex.keyframes({
  "0%, 60%": { opacity: opacity.hidden },
  "61%, 100%": { opacity: opacity.full },
});

const styles = stylex.create({
  crow: {
    display: "block",
    flexShrink: 0,
  },
  Small: { height: size.crowSmall, width: size.crowSmall },
  Large: { height: size.crowLarge, width: size.crowLarge },
  K: { fill: crowColor.body },
  D: { fill: crowColor.sheen },
  E: { fill: crowColor.eye },
  Crimson: { fill: crowColor.crimson },
  Pine: { fill: crowColor.pine },
  Ochre: { fill: crowColor.ochre },
  Cobalt: { fill: crowColor.cobalt },
  Plum: { fill: crowColor.plum },
  Teal: { fill: crowColor.teal },
  callingOff: { opacity: opacity.hidden },
  resting: {
    animationDuration: motion.call,
    animationIterationCount: "infinite",
    animationName: { default: call, "@media (prefers-reduced-motion: reduce)": "none" },
    animationTimingFunction: "steps(1)",
    opacity: { default: null, "@media (prefers-reduced-motion: reduce)": opacity.hidden },
  },
  calling: {
    animationDuration: motion.call,
    animationIterationCount: "infinite",
    animationName: { default: answer, "@media (prefers-reduced-motion: reduce)": "none" },
    animationTimingFunction: "steps(1)",
    opacity: { default: opacity.hidden, "@media (prefers-reduced-motion: reduce)": opacity.full },
  },
});

/** The ground an Agent's crow stands on; each Agent keeps one so it is known by sight. */
export type CrowGround = "Crimson" | "Pine" | "Ochre" | "Cobalt" | "Plum" | "Teal";

export const crowGrounds: ReadonlyArray<CrowGround> = [
  "Crimson",
  "Pine",
  "Ochre",
  "Cobalt",
  "Plum",
  "Teal",
];

export type CrowSize = "Small" | "Large";

/**
 * A decorative crow on its ground. A calling crow opens and shuts its beak, for
 * an agent at work; under reduced motion it holds its beak open instead.
 */
export const crow = <Message>(
  config: Readonly<{ ground: CrowGround; size: CrowSize; isCalling: boolean }>,
  h: HtmlBuilder<Message>,
): Html => {
  const inkStyle = (ink: Ink) => (ink === "G" ? styles[config.ground] : styles[ink]);

  const draw = (paths: ReturnType<typeof pathsOf>) =>
    paths.map(({ ink, d }) => h.path([h.D(d), h.Class(className(inkStyle(ink)))]));

  return h.svg(
    [
      h.ViewBox("0 0 16 16"),
      h.ShapeRendering("crispEdges"),
      h.AriaHidden(true),
      h.Class(className(styles.crow, styles[config.size])),
    ],
    [
      ...draw(shared),
      h.g([h.Class(className(config.isCalling && styles.resting))], draw(restingOnly)),
      h.g(
        [h.Class(className(config.isCalling ? styles.calling : styles.callingOff))],
        draw(callingOnly),
      ),
    ],
  );
};
