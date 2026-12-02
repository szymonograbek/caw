import * as stylex from "@stylexjs/stylex";
import type { Html, HtmlBuilder } from "foldkit/html";
import { className } from "./class-name.ts";
import { parseMarkdown } from "./markdown/markdown.ts";
import { markdownView } from "./markdown/markdown-view.ts";
import { breakpoint, size, space } from "./tokens.stylex.ts";

const styles = stylex.create({
  row: {
    gap: space.lg,
    alignItems: "start",
    display: "grid",
    gridTemplateColumns: {
      default: `${size.crowSmall} minmax(0, 1fr)`,
      [breakpoint.narrow]: "minmax(0, 1fr)",
    },
  },
  face: {
    display: { default: "block", [breakpoint.narrow]: "none" },
  },
});

/**
 * What the agent wrote: Markdown across the reading column, with no bubble,
 * led by the agent's picture on wide screens.
 */
export const agentReply = <Message>(text: string, face: Html, h: HtmlBuilder<Message>): Html =>
  h.div(
    [h.Class(className(styles.row))],
    [h.div([h.Class(className(styles.face))], [face]), markdownView(parseMarkdown(text), h)],
  );
