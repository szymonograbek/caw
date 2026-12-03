import { parserCtx, remarkCtx, schemaCtx, serializerCtx } from "@milkdown/kit/core";
import type { Ctx } from "@milkdown/kit/ctx";
import type { Node } from "@milkdown/kit/prose/model";
import type { BlockRange, MarkdownSource } from "./markdownSource.ts";
import { alignedWith, markdownSource, restoreSource } from "./markdownSource.ts";

export type EditorMarkdown = Readonly<{
  load: (markdown: string, shown: Node) => MarkdownSource;
  markdownOf: (source: MarkdownSource, doc: Node) => string;
}>;

const trailingLineBreaks = /\n+$/u;

export const editorMarkdown = (ctx: Ctx): EditorMarkdown => {
  const parse = ctx.get(parserCtx);
  const serialize = ctx.get(serializerCtx);
  const remark = ctx.get(remarkCtx);
  const schema = ctx.get(schemaCtx);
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
