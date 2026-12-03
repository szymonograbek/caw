import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import { changedLines, rebase } from "./page-rebase.ts";

/** Page text over a small alphabet, so generated pages repeat themselves the way prose does. */
const Text = Schema.String.check(Schema.isPattern(/^[ab# \n]{0,40}$/));

/** The person's words, marked with characters no Page text uses, so they can be found in the result. */
const Words = Schema.String.check(Schema.isPattern(/^[ab ]{0,8}$/));

const typed = (words: string) => `«${words}»`;

/** A cut point in a string, as a fraction of its length. */
const Cut = Schema.Finite.check(Schema.isBetween({ minimum: 0, maximum: 1 }));

const at = (text: string, cut: number) => Math.floor(text.length * cut);

const seed = { arbitrary: { seed: 20261202 } };

describe("rebase", () => {
  it.prop(
    "is the person's text when nothing else changed the Page",
    { base: Text, text: Text },
    ({ base, text }) => rebase({ base, text, current: base }) === text,
    seed,
  );

  it.prop(
    "changes nothing when the Page already holds the person's text, as when the same edit arrives twice",
    { base: Text, text: Text },
    ({ base, text }) => rebase({ base, text, current: text }) === text,
    seed,
  );

  it.prop(
    "keeps an Agent's appended text after the person's edit",
    { base: Text, words: Words, appended: Text, from: Cut, to: Cut },
    ({ base, words, appended, from, to }) => {
      const start = at(base, Math.min(from, to));
      const end = at(base, Math.max(from, to));
      const text = base.slice(0, start) + typed(words) + base.slice(end);

      return rebase({ base, text, current: base + appended }) === text + appended;
    },
    seed,
  );

  it.prop(
    "never loses the person's inserted text, whatever the file became",
    { base: Text, words: Words, current: Text, from: Cut, to: Cut },
    ({ base, words, current, from, to }) => {
      const start = at(base, Math.min(from, to));
      const end = at(base, Math.max(from, to));
      const text = base.slice(0, start) + typed(words) + base.slice(end);

      return rebase({ base, text, current }).includes(typed(words));
    },
    seed,
  );

  it("places the edit by its context when an Agent rewrote a section above it", () => {
    const base = "# Trip\n\nBudget: 2000 PLN\n\nAgent notes: none yet\n\nI want a quiet hotel.\n";
    const text = base.replace("a quiet hotel", "a quiet hotel near the beach");
    const current = base.replace("Agent notes: none yet", "Agent notes: three hotels found");

    expect(rebase({ base, text, current })).toBe(
      "# Trip\n\nBudget: 2000 PLN\n\nAgent notes: three hotels found\n\nI want a quiet hotel near the beach.\n",
    );
  });

  it("appends the person's words on their own line when their place is gone", () => {
    const base = "# Trip\n\nfind hotels\n";
    const text = "# Trip\n\nfind cheap hotels\n";
    const current = "# Plans\n\nsomething else entirely";

    expect(rebase({ base, text, current })).toBe("# Plans\n\nsomething else entirely\ncheap ");
  });
});

describe("changedLines", () => {
  it("is the whole lines around what changed", () => {
    expect(changedLines("# Pc\n\nbudget\n", "# Pc\n\nbudget 3000\nfind a GPU\n")).toBe(
      "budget 3000\nfind a GPU",
    );
  });

  it("leaves out the line below a line inserted above it", () => {
    expect(changedLines("## Findings\n", "Find a GPU.\n## Findings\n")).toBe("Find a GPU.");
  });

  it("is everything when the start was empty", () => {
    expect(changedLines("", "# Pc\nfind a GPU")).toBe("# Pc\nfind a GPU");
  });

  it.prop(
    "is whole lines of the new text, and empty when nothing changed",
    { before: Text, after: Text },
    ({ before, after }) => {
      const lines = changedLines(before, after);

      if (before === after) {
        return lines === "";
      }

      const afterLines = after.split("\n");

      return lines.split("\n").every((line) => afterLines.includes(line));
    },
    seed,
  );
});
