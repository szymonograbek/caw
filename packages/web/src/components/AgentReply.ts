import * as stylex from "@stylexjs/stylex";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { className } from "./className.ts";
import { parseMarkdown } from "./markdown.ts";
import { MarkdownView } from "./MarkdownView.ts";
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

export const AgentReply = <M, F extends View.Input<M, unknown>>(
  h: Html.H<M>,
  options: { readonly text: string; readonly face: F },
) =>
  h.div
    .class(className(styles.row))
    .children(
      h.div.class(className(styles.face)).children(options.face),
      MarkdownView(h, parseMarkdown(options.text)),
    );
