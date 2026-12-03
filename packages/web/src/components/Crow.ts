import * as stylex from "@stylexjs/stylex";
import { Schema } from "effect";
import type { Html } from "effect/ui/html";
import { className } from "./className.ts";
import { crowColor, motion, opacity, size } from "./tokens.stylex.ts";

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

const pixelsOf = (rows: ReadonlyArray<string>) =>
  new Set(rows.flatMap((row, y) => row.split("").map((ink, x) => `${x},${y},${ink}`)));

const resting = pixelsOf(RESTING);
const calling = pixelsOf(CALLING);

const squareOf = (pixel: string) => {
  const [x, y] = pixel.split(",");

  return `M${x} ${y}h1v1h-1z`;
};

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
  Tiny: { height: size.crowTiny, width: size.crowTiny },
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

export const CrowGround = Schema.Literals(["Crimson", "Pine", "Ochre", "Cobalt", "Plum", "Teal"]);

export type CrowGround = typeof CrowGround.Type;

export const crowGrounds: ReadonlyArray<CrowGround> = CrowGround.literals;

export type CrowSize = "Tiny" | "Small" | "Large";

export const Crow = <M>(
  h: Html.H<M>,
  options: { readonly ground: CrowGround; readonly size: CrowSize; readonly isCalling: boolean },
) => {
  const inkStyle = (ink: Ink) => (ink === "G" ? styles[options.ground] : styles[ink]);

  const draw = (paths: ReturnType<typeof pathsOf>) =>
    paths.map(({ ink, d }) => h.path.attr("d", d).class(className(inkStyle(ink))));

  return h.svg
    .attrs({ viewBox: "0 0 16 16", "shape-rendering": "crispEdges", "aria-hidden": "true" })
    .class(className(styles.crow, styles[options.size]))
    .children(
      draw(shared),
      h.g.class(className(options.isCalling && styles.resting)).children(draw(restingOnly)),
      h.g
        .class(className(options.isCalling ? styles.calling : styles.callingOff))
        .children(draw(callingOnly)),
    );
};
