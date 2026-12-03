import { assert, it } from "@effect/vitest";
import { Option, Schema } from "effect";
import { describe, expect, test } from "vitest";
import type { TextAnchor, TextRange } from "./text-anchor.ts";
import { anchorAt, contextLength, findAnchor } from "./text-anchor.ts";

/**
 * Text from a few pieces, so quotes repeat often with the same words around
 * them, as list items and table cells do, mixed with emoji and line breaks.
 */
const Piece = Schema.Literals(["a", "b", "GPU", " ", "\n", "🐦", "zł", "Proxmox VE"]);

const Pieces = Schema.Array(Piece).check(Schema.isMinLength(1), Schema.isMaxLength(120));

/** Any text at all, which rarely repeats. */
const AnyText = Schema.String.check(Schema.isMinLength(1));

const Offset = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0));

const Length = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 60 }));

const rangeIn = (text: string, start: number, length: number): TextRange => {
  const from = start % text.length;

  return { from, to: Math.min(text.length, from + length) };
};

const anchorOf = (text: string, range: TextRange): TextAnchor =>
  Option.getOrThrowWith(anchorAt(text, range), () => new Error("the range holds no text"));

/** Whether `range` of `text` holds the anchor's quote with its prefix before and suffix after. */
const holdsAnchor = (text: string, range: TextRange, anchor: TextAnchor) =>
  text.slice(range.from, range.to) === anchor.quote &&
  text.slice(range.from - anchor.prefix.length, range.from) === anchor.prefix &&
  text.slice(range.to, range.to + anchor.suffix.length) === anchor.suffix;

const runs = { arbitrary: { seed: 20261203, runs: 1000 } };

const foundIn = (text: string, anchor: TextAnchor) =>
  Option.getOrThrowWith(findAnchor(text, anchor), () => new Error("the anchor was not found"));

describe("finding an anchor in the text it was made from", () => {
  it.prop(
    "repetitive text: it finds the range, or one with the same quote and context",
    { pieces: Pieces, start: Offset, length: Length },
    ({ pieces, start, length }) => {
      const text = pieces.join("");
      const range = rangeIn(text, start, length);
      const anchor = anchorOf(text, range);

      assert.isTrue(holdsAnchor(text, foundIn(text, anchor), anchor));
    },
    runs,
  );

  it.prop(
    "any text: it finds the range itself",
    { text: AnyText, start: Offset, length: Length },
    ({ text, start, length }) => {
      const range = rangeIn(text, start, length);
      const anchor = anchorOf(text, range);
      const found = foundIn(text, anchor);

      // Arbitrary text that repeats its quote with the same context could match elsewhere too.
      assert.isTrue(
        (found.from === range.from && found.to === range.to) || holdsAnchor(text, found, anchor),
      );
    },
    runs,
  );
});

describe("finding an anchor after the text changed", () => {
  it.prop(
    "text added or removed outside the quote leaves the quote found",
    {
      pieces: Pieces,
      start: Offset,
      length: Length,
      at: Offset,
      removed: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 20 })),
      added: Schema.String,
    },
    ({ pieces, start, length, at, removed, added }) => {
      const text = pieces.join("");
      const range = rangeIn(text, start, length);
      const anchor = anchorOf(text, range);
      // The edit lands before the quote or after it, never inside.
      const before = at % 2 === 0;

      const editAt = before
        ? at % (range.from + 1)
        : range.to + (at % (text.length - range.to + 1));

      const cut = before ? Math.min(removed, range.from - editAt) : removed;

      const edited = text.slice(0, editAt) + added + text.slice(editAt + cut);

      const found = foundIn(edited, anchor);

      assert.strictEqual(edited.slice(found.from, found.to), anchor.quote);
    },
    runs,
  );

  it.prop(
    "text added at the start leaves the quote found where it moved",
    { text: AnyText, start: Offset, length: Length, added: Schema.String },
    ({ text, start, length, added }) => {
      const range = rangeIn(text, start, length);
      const anchor = anchorOf(text, range);
      const edited = added + text;
      const found = foundIn(edited, anchor);

      assert.isTrue(
        (found.from === range.from + added.length && found.to === range.to + added.length) ||
          holdsAnchor(edited, found, anchor),
      );
    },
    runs,
  );
});

describe("an anchor", () => {
  const page = "Buy the GPU. Then sell the GPU. Never lend the GPU to Kasia.";

  test("keeps up to 32 characters of context on each side", () => {
    const text = `${"x".repeat(50)}quote${"y".repeat(50)}`;

    expect(anchorAt(text, { from: 50, to: 55 })).toEqual(
      Option.some({
        quote: "quote",
        prefix: "x".repeat(contextLength),
        suffix: "y".repeat(contextLength),
      }),
    );
  });

  test("of a quote that appears three times finds the one it was made at", () => {
    const second = page.indexOf("GPU", page.indexOf("GPU") + 1);
    const third = page.lastIndexOf("GPU");

    for (const from of [page.indexOf("GPU"), second, third]) {
      const range = { from, to: from + 3 };

      expect(findAnchor(page, anchorOf(page, range))).toEqual(Option.some(range));
    }
  });

  test("whose quote was deleted is not found", () => {
    const anchor = anchorOf(page, { from: 0, to: 3 });

    expect(findAnchor(page.replace("Buy", "Get"), anchor)).toEqual(Option.none());
  });

  test("whose context changed still finds the quote", () => {
    const from = page.lastIndexOf("GPU");
    const anchor = anchorOf(page, { from, to: from + 3 });
    const edited = page.replace("Never lend", "Do not give");
    const moved = edited.lastIndexOf("GPU");

    expect(findAnchor(edited, anchor)).toEqual(Option.some({ from: moved, to: moved + 3 }));
  });

  test("is not made from an empty range", () => {
    expect(anchorAt(page, { from: 4, to: 4 })).toEqual(Option.none());
  });

  test("never keeps half an emoji in its context", () => {
    const bird = "🐦";
    const text = `${bird.repeat(20)}xGPUx${bird.repeat(20)}`;
    const from = text.indexOf("GPU");

    // 32 characters back and forward would each end in the middle of a bird.
    expect(anchorAt(text, { from, to: from + 3 })).toEqual(
      Option.some({ quote: "GPU", prefix: `${bird.repeat(15)}x`, suffix: `x${bird.repeat(15)}` }),
    );
  });
});
