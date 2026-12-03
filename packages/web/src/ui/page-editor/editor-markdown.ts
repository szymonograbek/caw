import { parserCtx, remarkCtx, schemaCtx, serializerCtx } from "@milkdown/kit/core";
import type { Ctx } from "@milkdown/kit/ctx";
import type { Node } from "@milkdown/kit/prose/model";
import type { BlockRange, MarkdownSource } from "./markdown-source.ts";
import { alignedWith, markdownSource, restoreSource } from "./markdown-source.ts";

/**
 * Reads and writes a Page's Markdown through a Milkdown editor's own parser
 * and serializer, keeping the text of every block the person did not change.
 */
export type EditorMarkdown = Readonly<{
  /** Splits Markdown into its blocks, given the document the editor shows for it. */
  load: (markdown: string, shown: Node) => MarkdownSource;
  /** The Markdown for `doc`, with the loaded text of every unchanged block. */
  markdownOf: (source: MarkdownSource, doc: Node) => string;
}>;

const trailingLineBreaks = /\n+$/u;

/** Built from a created editor's context, which holds its schema, parser and serializer. */
export const editorMarkdown = (ctx: Ctx): EditorMarkdown => {
  const parse = ctx.get(parserCtx);
  const serialize = ctx.get(serializerCtx);
  const remark = ctx.get(remarkCtx);
  const schema = ctx.get(schemaCtx);
  // Nodes never change, and a keystroke replaces only the top-level node it
  // lands in, so every other node's text comes from here.
  const serialized = new WeakMap<Node, string>();

  const serializeNode = (node: Node): string => {
    const cached = serialized.get(node);

    if (cached !== undefined) {
      return cached;
    }

    const text = serialize(schema.topNodeType.create(null, [node])).replace(trailingLineBreaks, "");
    serialized.set(node, text);

    return text;
  };

  const nodesOf = (doc: Node): ReadonlyArray<string> => {
    const nodes: Array<string> = [];
    doc.forEach((node) => {
      nodes.push(serializeNode(node));
    });

    return nodes;
  };

  const load = (markdown: string, shown: Node): MarkdownSource => {
    const ranges = remark.parse(markdown).children.flatMap((block): ReadonlyArray<BlockRange> => {
      const start = block.position?.start.offset;
      const end = block.position?.end.offset;

      return start === undefined || end === undefined ? [] : [{ start, end }];
    });

    const alone = markdownSource(markdown, ranges, (source) => nodesOf(parse(source)));

    return alignedWith(alone, nodesOf(shown));
  };

  const markdownOf = (source: MarkdownSource, doc: Node): string =>
    restoreSource(source, nodesOf(doc));

  return { load, markdownOf };
};
