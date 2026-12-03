import { Option } from "effect";

export type SourceBlock = Readonly<{
  separatorBefore: string;
  source: string;
  nodes: ReadonlyArray<string>;
}>;

export type MarkdownSource = Readonly<{
  blocks: ReadonlyArray<SourceBlock>;
  trailing: string;
}>;

export type BlockRange = Readonly<{ start: number; end: number }>;

const isShown = (node: string) => node.length > 0;

export const markdownSource = (
  markdown: string,
  ranges: ReadonlyArray<BlockRange>,
  serializeNodes: (source: string) => ReadonlyArray<string>,
): MarkdownSource => {
  const blocks: Array<SourceBlock> = [];
  let previousEnd = 0;

  for (const range of ranges) {
    const source = markdown.slice(range.start, range.end);
    blocks.push({
      separatorBefore: markdown.slice(previousEnd, range.start),
      source,
      nodes: serializeNodes(source).filter(isShown),
    });
    previousEnd = range.end;
  }

  return { blocks, trailing: markdown.slice(previousEnd) };
};

export const alignedWith = (
  source: MarkdownSource,
  loaded: ReadonlyArray<string>,
): MarkdownSource => {
  const shown = loaded.filter(isShown);
  const counted = source.blocks.reduce((total, block) => total + block.nodes.length, 0);

  if (counted !== shown.length) {
    return source;
  }

  let next = 0;

  const blocks = source.blocks.map((block): SourceBlock => {
    const nodes = shown.slice(next, next + block.nodes.length);
    next += block.nodes.length;

    return { separatorBefore: block.separatorBefore, source: block.source, nodes };
  });

  return { blocks, trailing: source.trailing };
};

const commonSubsequence = (
  a: ReadonlyArray<string>,
  b: ReadonlyArray<string>,
): ReadonlyArray<readonly [number, number]> => {
  let head = 0;

  while (head < a.length && head < b.length && a[head] === b[head]) {
    head += 1;
  }

  let tail = 0;

  while (
    tail < a.length - head &&
    tail < b.length - head &&
    a[a.length - 1 - tail] === b[b.length - 1 - tail]
  ) {
    tail += 1;
  }

  const rows = a.length - head - tail;
  const width = b.length - head - tail + 1;
  const table = Array.from({ length: (rows + 1) * width }, () => 0);
  const lengthAt = (i: number, j: number) => table[i * width + j] ?? 0;

  for (let i = rows - 1; i >= 0; i -= 1) {
    for (let j = width - 2; j >= 0; j -= 1) {
      table[i * width + j] =
        a[head + i] === b[head + j]
          ? lengthAt(i + 1, j + 1) + 1
          : Math.max(lengthAt(i + 1, j), lengthAt(i, j + 1));
    }
  }

  const pairs: Array<readonly [number, number]> = [];

  for (let k = 0; k < head; k += 1) {
    pairs.push([k, k]);
  }

  let i = 0;
  let j = 0;

  while (i < rows && j < width - 1) {
    if (a[head + i] === b[head + j]) {
      pairs.push([head + i, head + j]);
      i += 1;
      j += 1;
    } else if (lengthAt(i + 1, j) >= lengthAt(i, j + 1)) {
      i += 1;
    } else {
      j += 1;
    }
  }

  for (let k = 0; k < tail; k += 1) {
    pairs.push([a.length - tail + k, b.length - tail + k]);
  }

  return pairs;
};

type KeptBlock = Readonly<{ index: number; block: SourceBlock }>;

const keptBlocks = (
  source: MarkdownSource,
  current: ReadonlyArray<string>,
): ReadonlyMap<number, KeptBlock> => {
  const owners = source.blocks.flatMap((block, index) => block.nodes.map(() => index));
  const originalNodes = source.blocks.flatMap((block) => block.nodes);

  const matches = new Map<number, Array<number>>();

  for (const [original, inCurrent] of commonSubsequence(originalNodes, current)) {
    const owner = owners[original] ?? -1;
    matches.set(owner, [...(matches.get(owner) ?? []), inCurrent]);
  }

  const kept = new Map<number, KeptBlock>();

  for (const [index, block] of source.blocks.entries()) {
    const [first, ...rest] = matches.get(index) ?? [];
    const isWhole = first !== undefined && rest.length + 1 === block.nodes.length;

    if (isWhole && rest.every((match, k) => match === first + k + 1)) {
      kept.set(first, { index, block });
    }
  }

  return kept;
};

type Item = Readonly<{ text: string; maybeOrigin: Option.Option<number> }>;

const gapItems = (
  source: MarkdownSource,
  fromBlock: number,
  toBlock: number,
  written: ReadonlyArray<string>,
): ReadonlyArray<Item> => {
  const items: Array<Item> = [];
  let placed = 0;

  for (const [offset, block] of source.blocks.slice(fromBlock, toBlock).entries()) {
    const origin = Option.some(fromBlock + offset);
    const maybeWritten = Option.fromUndefinedOr(written[placed]);

    if (block.nodes.length === 0) {
      items.push({ text: block.source, maybeOrigin: origin });
    } else if (Option.isSome(maybeWritten)) {
      items.push({ text: maybeWritten.value, maybeOrigin: origin });
      placed += 1;
    }
  }

  return [
    ...items,
    ...written.slice(placed).map((text): Item => ({ text, maybeOrigin: Option.none() })),
  ];
};

const blockBreak = "\n\n";

const separatorBetween = (source: MarkdownSource, previous: Item, next: Item): string => {
  if (
    Option.isSome(previous.maybeOrigin) &&
    Option.isSome(next.maybeOrigin) &&
    previous.maybeOrigin.value < next.maybeOrigin.value
  ) {
    return source.blocks[next.maybeOrigin.value]?.separatorBefore ?? blockBreak;
  }

  return blockBreak;
};

export const restoreSource = (source: MarkdownSource, current: ReadonlyArray<string>): string => {
  const shown = current.filter(isShown);
  const kept = keptBlocks(source, shown);

  const items: Array<Item> = [];
  let nextBlock = 0;
  let pending: Array<string> = [];
  let skipUntil = 0;

  for (const [index, node] of shown.entries()) {
    const maybeKept = Option.fromUndefinedOr(kept.get(index));

    if (index < skipUntil) {
      continue;
    }

    if (Option.isNone(maybeKept)) {
      pending.push(node);
      continue;
    }

    const { index: block, block: keptBlock } = maybeKept.value;
    items.push(...gapItems(source, nextBlock, block, pending), {
      text: keptBlock.source,
      maybeOrigin: Option.some(block),
    });
    pending = [];
    nextBlock = block + 1;
    skipUntil = index + keptBlock.nodes.length;
  }

  items.push(...gapItems(source, nextBlock, source.blocks.length, pending));

  const [first, ...rest] = items;

  if (first === undefined) {
    return source.blocks.length === 0 ? source.trailing : "";
  }

  let markdown = (source.blocks[0]?.separatorBefore ?? "") + first.text;
  let previous = first;

  for (const item of rest) {
    markdown += separatorBetween(source, previous, item) + item.text;
    previous = item;
  }

  return markdown + (source.blocks.length === 0 ? "\n" : source.trailing);
};
