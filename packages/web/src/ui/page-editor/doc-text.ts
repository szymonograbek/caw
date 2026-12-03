import type { Node } from "@milkdown/kit/prose/model";
import type { TextRange } from "./text-anchor.ts";

/** Stands for an inline node that is not text, such as an image, one character per position. */
const objectCharacter = "￼";

/** One block of text: where it starts in the text, and where its content starts in the document. */
type Block = Readonly<{ at: number; pos: number; length: number }>;

/**
 * A document's text as the reader sees it, its text blocks joined by "\n",
 * with the way back to document positions. Inside a block every document
 * position is one character, so offsets map one to one.
 */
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

/**
 * The document range for a range of the text. An end on the "\n" between two
 * blocks falls at the end of the first one.
 */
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

/**
 * The text range for a document range, such as a selection. A position
 * outside any text block, such as between two blocks, moves to the nearest
 * text inside the range.
 */
export const textRangeOf = (doc: DocText, range: TextRange): TextRange => {
  const from = doc.blocks.find((block) => block.pos + block.length >= range.from);
  const to = doc.blocks.findLast((block) => block.pos <= range.to);

  const fromOffset =
    from === undefined ? doc.text.length : from.at + Math.max(0, range.from - from.pos);

  const toOffset = to === undefined ? 0 : to.at + Math.min(to.length, range.to - to.pos);

  return { from: fromOffset, to: Math.max(fromOffset, toOffset) };
};
