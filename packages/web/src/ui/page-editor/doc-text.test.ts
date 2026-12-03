import { assert, it } from "@effect/vitest";
import { CrepeBuilder } from "@milkdown/crepe/builder";
import { codeMirror } from "@milkdown/crepe/feature/code-mirror";
import { listItem } from "@milkdown/crepe/feature/list-item";
import { table } from "@milkdown/crepe/feature/table";
import { editorViewCtx } from "@milkdown/kit/core";
import type { Node } from "@milkdown/kit/prose/model";
import { Effect, Option } from "effect";
import { describe } from "vitest";
import { docRangeOf, docText, textRangeOf } from "./doc-text.ts";
import homelab from "./fixtures/homelab-pc-research.md?raw";
import { anchorAt, findAnchor } from "./text-anchor.ts";

/** The document Crepe makes of `markdown`, with the features that change its schema. */
const docOf = (markdown: string) =>
  Effect.acquireRelease(
    Effect.promise(() => {
      const root = document.createElement("div");
      document.body.append(root);

      return new CrepeBuilder({ root, defaultValue: markdown })
        .addFeature(listItem)
        .addFeature(table)
        .addFeature(codeMirror)
        .create();
    }),
    (editor) => Effect.promise(() => editor.destroy()),
  ).pipe(Effect.map((editor) => editor.action((ctx): Node => ctx.get(editorViewCtx).state.doc)));

const short = [
  "# Homelab",
  "",
  "Buy the **GPU** now.",
  "",
  "- first *item*",
  "- second",
  "",
  "```sh",
  "echo hi",
  "echo bye",
  "```",
].join("\n");

describe("a Page's text as the reader sees it", () => {
  it.effect("joins its blocks with line breaks, without Markdown", () =>
    Effect.gen(function* () {
      const doc = yield* docOf(short);

      assert.strictEqual(
        docText(doc).text,
        "Homelab\nBuy the GPU now.\nfirst item\nsecond\necho hi\necho bye\n",
      );
    }).pipe(Effect.scoped),
  );

  it.effect("every offset maps to a document position and back", () =>
    Effect.gen(function* () {
      const doc = yield* docOf(homelab);
      const text = docText(doc);

      for (let offset = 0; offset <= text.text.length; offset += 1) {
        const range = { from: offset, to: offset };

        assert.deepStrictEqual(textRangeOf(text, docRangeOf(text, range)), range);
      }
    }).pipe(Effect.scoped),
  );

  it.effect("a range inside one block selects that text in the document", () =>
    Effect.gen(function* () {
      const doc = yield* docOf(homelab);
      const text = docText(doc);
      const quote = "Dell OptiPlex 7080 Micro";
      const from = text.text.indexOf(quote);
      const range = docRangeOf(text, { from, to: from + quote.length });

      assert.strictEqual(doc.textBetween(range.from, range.to), quote);
    }).pipe(Effect.scoped),
  );

  it.effect("a selection across blocks quotes their text with a line break between", () =>
    Effect.gen(function* () {
      const doc = yield* docOf(short);
      const text = docText(doc);
      const from = text.text.indexOf("now.");
      const to = text.text.indexOf("item") + "item".length;
      const selection = docRangeOf(text, { from, to });

      const anchor = anchorAt(text.text, textRangeOf(text, selection));

      assert.deepStrictEqual(
        Option.map(anchor, ({ quote }) => quote),
        Option.some("now.\nfirst item"),
      );
    }).pipe(Effect.scoped),
  );

  it.effect("a quote in a table cell is found again after the Page changes above it", () =>
    Effect.gen(function* () {
      const before = yield* docOf(homelab);
      const beforeText = docText(before).text;
      const quote = "1,080 zł";
      const from = beforeText.indexOf(quote);
      const anchor = Option.getOrThrow(anchorAt(beforeText, { from, to: from + quote.length }));

      const after = yield* docOf(`Intro paragraph added by an Agent.\n\n${homelab}`);
      const afterText = docText(after);
      const found = Option.getOrThrow(findAnchor(afterText.text, anchor));
      const range = docRangeOf(afterText, found);

      assert.strictEqual(after.textBetween(range.from, range.to), quote);
    }).pipe(Effect.scoped),
  );
});
