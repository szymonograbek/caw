import { assert, it } from "@effect/vitest";
import { Schema } from "effect";
import { describe, expect } from "vitest";
import type { MarkdownSource, SourceBlock } from "./markdown-source.ts";
import { alignedWith, markdownSource, restoreSource } from "./markdown-source.ts";

/**
 * Blocks as the editor sees them. Node text comes from a few letters, so two
 * blocks often serialize alike, as two `---` rules or two equal list items do.
 */
const Block = Schema.Struct({
  separatorBefore: Schema.String,
  source: Schema.String,
  nodes: Schema.Array(Schema.Literals(["a", "b", "c"])).check(Schema.isMaxLength(3)),
});

const Blocks = Schema.Array(Block).check(Schema.isMaxLength(12));

/** Blocks that each parse into one node, all different, as most Pages are. */
const OneNodeBlock = Schema.Struct({ separatorBefore: Schema.String, source: Schema.String });

const OneNodeBlocks = Schema.Array(OneNodeBlock).check(
  Schema.isMinLength(1),
  Schema.isMaxLength(12),
);

type OneNodeBlock = typeof OneNodeBlock.Type;

const distinct = (blocks: ReadonlyArray<OneNodeBlock>): ReadonlyArray<SourceBlock> =>
  blocks.map((block, index) => ({ ...block, nodes: [`node ${index}`] }));

const nodesOf = (source: MarkdownSource) => source.blocks.flatMap((block) => block.nodes);

/** The Markdown the blocks were split from. */
/** `blocks` with the one at `at` written differently. */
const rewritten = (blocks: ReadonlyArray<SourceBlock>, at: number, change: Partial<SourceBlock>) =>
  blocks.flatMap((block, index) => (index === at ? [Object.assign({}, block, change)] : [block]));

const joined = (blocks: ReadonlyArray<SourceBlock>, trailing: string) =>
  blocks.map((block) => block.separatorBefore + block.source).join("") + trailing;

const runs = { arbitrary: { seed: 20261202, runs: 500 } };

describe("restoring a Page's Markdown from the editor", () => {
  it.prop(
    "nodes the person left alone give back the loaded Markdown exactly",
    { blocks: Blocks, trailing: Schema.String },
    ({ blocks, trailing }) => {
      const source = { blocks, trailing };

      assert.strictEqual(restoreSource(source, nodesOf(source)), joined(blocks, trailing));
    },
    runs,
  );

  it.prop(
    "editing one block changes only that block's text",
    { blocks: OneNodeBlocks, trailing: Schema.String, pick: Schema.Int },
    ({ blocks, trailing, pick }) => {
      const source = { blocks: distinct(blocks), trailing };
      const target = Math.abs(pick) % blocks.length;
      const edited = "edited block";
      const nodes = nodesOf(source).map((node, index) => (index === target ? edited : node));

      const expected = joined(rewritten(source.blocks, target, { source: edited }), trailing);

      assert.strictEqual(restoreSource(source, nodes), expected);
    },
    runs,
  );

  it.prop(
    "deleting one block removes its text and one separator next to it",
    { blocks: OneNodeBlocks, trailing: Schema.String, pick: Schema.Int },
    ({ blocks, trailing, pick }) => {
      const source = { blocks: distinct(blocks), trailing };
      const target = Math.abs(pick) % blocks.length;
      const nodes = nodesOf(source).filter((_, index) => index !== target);

      const remaining = source.blocks.filter((_, index) => index !== target);
      const [first, ...rest] = remaining;
      // The first block that remains starts where the file did.

      const expected =
        first === undefined
          ? ""
          : joined(
              [{ ...first, separatorBefore: source.blocks[0]?.separatorBefore ?? "" }, ...rest],
              trailing,
            );

      assert.strictEqual(restoreSource(source, nodes), expected);
    },
    runs,
  );

  it.prop(
    "a block the person adds goes in between, and every other block keeps its text",
    { blocks: OneNodeBlocks, trailing: Schema.String, pick: Schema.Int },
    ({ blocks, trailing, pick }) => {
      const source = { blocks: distinct(blocks), trailing };
      const at = 1 + (Math.abs(pick) % blocks.length);
      const added = "added block";
      const nodes = nodesOf(source).toSpliced(at, 0, added);

      const expected =
        at < blocks.length
          ? joined(rewritten(source.blocks, at, { separatorBefore: `\n\n${added}\n\n` }), trailing)
          : joined(source.blocks, `\n\n${added}${trailing}`);

      assert.strictEqual(restoreSource(source, nodes), expected);
    },
    runs,
  );

  it.prop(
    "a block the editor does not show stays in place while the person edits next to it",
    { blocks: OneNodeBlocks, trailing: Schema.String },
    ({ blocks, trailing }) => {
      const hidden: SourceBlock = {
        separatorBefore: "\n\n",
        source: "[caw]: https://caw.dev",
        nodes: [],
      };

      const shown = distinct(blocks);
      const last = shown.length - 1;
      const edited = "edited block";
      const source = { blocks: [...shown, hidden], trailing };
      const nodes = nodesOf(source).map((node, index) => (index === last ? edited : node));

      const expected = joined([...rewritten(shown, last, { source: edited }), hidden], trailing);

      assert.strictEqual(restoreSource(source, nodes), expected);
    },
    runs,
  );

  it("a new Page ends with a line break", () => {
    expect(restoreSource({ blocks: [], trailing: "" }, ["Find me a GPU"])).toBe("Find me a GPU\n");
  });
});

describe("splitting a Page's Markdown into blocks", () => {
  it.prop(
    "the blocks and what lies between them join back into the Markdown",
    { markdown: Schema.String, cuts: Schema.Array(Schema.Int) },
    ({ markdown, cuts }) => {
      const offsets = [
        ...new Set(cuts.map((cut) => Math.abs(cut) % (markdown.length + 1))),
      ].toSorted((left, right) => left - right);

      const ranges = offsets.flatMap((start, index) =>
        index % 2 === 0 ? [{ start, end: offsets[index + 1] ?? markdown.length }] : [],
      );

      const source = markdownSource(markdown, ranges, (text) => [text]);

      assert.strictEqual(joined(source.blocks, source.trailing), markdown);
      assert.strictEqual(restoreSource(source, nodesOf(source)), markdown);
    },
    runs,
  );
});

describe("aligning blocks with what the editor loaded", () => {
  it.prop(
    "the nodes the editor loaded give back the loaded Markdown, however each block parsed alone",
    { blocks: OneNodeBlocks, trailing: Schema.String },
    ({ blocks, trailing }) => {
      const alone = { blocks: distinct(blocks), trailing };
      const loaded = alone.blocks.map((_, index) => `in context ${index}`);

      assert.strictEqual(
        restoreSource(alignedWith(alone, loaded), loaded),
        joined(alone.blocks, trailing),
      );
    },
    runs,
  );

  it.prop(
    "a different number of nodes leaves the blocks as they parsed alone",
    { blocks: OneNodeBlocks, trailing: Schema.String },
    ({ blocks, trailing }) => {
      const alone = { blocks: distinct(blocks), trailing };

      assert.deepStrictEqual(alignedWith(alone, [...nodesOf(alone), "extra"]), alone);
    },
    runs,
  );
});
