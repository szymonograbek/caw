import * as stylex from "@stylexjs/stylex";
import type { Html, HtmlBuilder } from "foldkit/html";
import { className } from "./class-name.ts";
import { color, font, radius, size, space } from "./tokens.stylex.ts";

const styles = stylex.create({
  banner: {
    borderColor: color.border,
    borderRadius: radius.lg,
    borderStyle: "solid",
    borderWidth: size.hairline,
    gap: space.md,
    paddingBlock: space.sm,
    paddingInline: space.md,
    alignItems: "center",
    backgroundColor: color.sidebar,
    color: color.text,
    display: "flex",
    fontSize: font.sizeSm,
  },
  text: {
    margin: space.none,
    overflowWrap: "anywhere",
    minWidth: space.none,
  },
});

/** A line that says who is busy with what is on screen, led by their picture. */
export const statusBanner = <Message>(
  config: Readonly<{ text: string; face: Html }>,
  h: HtmlBuilder<Message>,
): Html =>
  h.div(
    [h.Role("status"), h.Class(className(styles.banner))],
    [config.face, h.p([h.Class(className(styles.text))], [config.text])],
  );
