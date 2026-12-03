import { assert, it } from "@effect/vitest";
import { CrepeBuilder } from "@milkdown/crepe/builder";
import { listItem } from "@milkdown/crepe/feature/list-item";
import { editorViewCtx } from "@milkdown/kit/core";
import type { Node } from "@milkdown/kit/prose/model";
import { Effect, Option } from "effect";
import { describe } from "vitest";
import { docText } from "./doc-text.ts";
import type { Highlight } from "./highlights.ts";
import { placeHighlights } from "./highlights.ts";
import { anchorAt } from "./text-anchor.ts";

const docOf = (markdown: string) =>
  Effect.acquireRelease(
    Effect.promise(() => {
      const root = document.createElement("div");
      document.body.append(root);

      return new CrepeBuilder({ root, defaultValue: markdown }).addFeature(listItem).create();
    }),
    (editor) => Effect.promise(() => editor.destroy()),
  ).pipe(Effect.map((editor) => editor.action((ctx): Node => ctx.get(editorViewCtx).state.doc)));

const page = [
  "# GPUs",
  "",
  "- The **RTX 4060** is quiet.",
  "- The RTX 4060 Ti is faster.",
  "- Skip the RTX 4060 if you game in 4K.",
].join("\n");

/** A highlight on the `occurrence`th time `quote` appears in the text of `doc`. */
const highlightOn = (doc: Node, quote: string, occurrence: number, id: string): Highlight => {
  const text = docText(doc).text;
  let from = -1;

  for (let seen = 0; seen <= occurrence; seen += 1) {
    from = text.indexOf(quote, from + 1);
  }

  return {
    id,
    anchor: Option.getOrThrow(anchorAt(text, { from, to: from + quote.length })),
    emphasis: "Normal",
  };
};

describe("highlights in a Page", () => {
  it.effect("a quote that appears three times is marked where it was made", () =>
    Effect.gen(function* () {
      const doc = yield* docOf(page);
      const highlights = [0, 1, 2].map((index) => highlightOn(doc, "RTX 4060", index, `${index}`));

      const { placed, missing } = placeHighlights(doc, highlights);

      assert.deepStrictEqual(missing, []);
      assert.deepStrictEqual(
        placed.map(({ range }) => doc.textBetween(range.from - 4, range.to + 3)),
        ["The RTX 4060 is", "The RTX 4060 Ti", "the RTX 4060 if"],
      );
    }).pipe(Effect.scoped),
  );

  it.effect("a quote the Page no longer holds is missing, and the others stay", () =>
    Effect.gen(function* () {
      const before = yield* docOf(page);
      const kept = highlightOn(before, "is quiet", 0, "kept");
      const gone = highlightOn(before, "game in 4K", 0, "gone");
      const after = yield* docOf(page.replace("game in 4K", "play at 1440p"));

      const { placed, missing } = placeHighlights(after, [kept, gone]);

      assert.deepStrictEqual(missing, ["gone"]);
      assert.deepStrictEqual(
        placed.map(({ highlight }) => highlight.id),
        ["kept"],
      );
    }).pipe(Effect.scoped),
  );
});
