import type { Node } from "@milkdown/kit/prose/model";
import type { TextRange } from "./textAnchor.ts";

const objectCharacter = "￼";

type Block = Readonly<{ at: number; pos: number; length: number }>;

export type DocText = Readonly<{ text: string; blocks: ReadonlyArray<Block> }>;

const inlineText = (node: Node) =>
  node.isText ? (node.text ?? "") : objectCharacter.repeat(node.nodeSize);

export const docText = (doc: Node): DocText => {
  const blocks: Array<Block> = [];
  const parts: Array<string> = [];
  let at = 0;

  doc.descendants((node, pos) => {
    if (!node.isTextblock) {
      return true;
    }

    if (blocks.length > 0) {
      parts.push("\n");
      at += 1;
    }

    const content: Array<string> = [];
    node.forEach((child) => content.push(inlineText(child)));
    const text = content.join("");
    blocks.push({ at, pos: pos + 1, length: text.length });
    parts.push(text);
    at += text.length;

    return false;
  });

  return { text: parts.join(""), blocks };
};

export const docRangeOf = (doc: DocText, range: TextRange): TextRange => {
  const positionOf = (offset: number) => {
    const block = doc.blocks.findLast((candidate) => candidate.at <= offset) ?? doc.blocks[0];

    if (block === undefined) {
      return 0;
    }

    return block.pos + Math.min(Math.max(0, offset - block.at), block.length);
  };

  return { from: positionOf(range.from), to: positionOf(range.to) };
};

export const textRangeOf = (doc: DocText, range: TextRange): TextRange => {
  const from = doc.blocks.find((block) => block.pos + block.length >= range.from);
  const to = doc.blocks.findLast((block) => block.pos <= range.to);

  const fromOffset =
    from === undefined ? doc.text.length : from.at + Math.max(0, range.from - from.pos);

  const toOffset = to === undefined ? 0 : to.at + Math.min(to.length, range.to - to.pos);

  return { from: fromOffset, to: Math.max(fromOffset, toOffset) };
};
