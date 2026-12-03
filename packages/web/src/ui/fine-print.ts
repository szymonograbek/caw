import * as stylex from "@stylexjs/stylex";
import type { Html, HtmlBuilder } from "foldkit/html";
import { className } from "./class-name.ts";
import { color, font, space } from "./tokens.stylex.ts";

const styles = stylex.create({
  details: {
    color: color.faint,
    fontSize: font.sizeXs,
    lineHeight: font.lineBody,
  },
  summary: {
    cursor: "pointer",
  },
  list: {
    margin: space.none,
    overflowWrap: "anywhere",
    paddingInlineStart: space.lg,
  },
});

/** A quiet note that opens to a list of details, for things worth knowing but not worth attention. */
export const finePrint = <Message>(
  config: Readonly<{
    summary: string;
    items: ReadonlyArray<{ readonly id: string; readonly text: string }>;
  }>,
  h: HtmlBuilder<Message>,
): Html =>
  h.details(
    [h.Class(className(styles.details))],
    [
      h.summary([h.Class(className(styles.summary))], [config.summary]),
      h.ul(
        [h.Class(className(styles.list))],
        config.items.map((item) => h.keyed("li")(item.id, [], [item.text])),
      ),
    ],
  );
