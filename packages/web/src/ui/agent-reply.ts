import type { Html, HtmlBuilder } from "foldkit/html";
import { parseMarkdown } from "./markdown/markdown.ts";
import { markdownView } from "./markdown/markdown-view.ts";

/** What the agent wrote: Markdown across the full reading column, with no bubble and no avatar. */
export const agentReply = <Message>(text: string, h: HtmlBuilder<Message>): Html =>
  markdownView(parseMarkdown(text), h);
