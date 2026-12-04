import { describe, expect, it } from "@effect/vitest";
import { DateTime, Effect, Option, Schema } from "effect";
import { TestClock } from "effect/testing";
import { Memory, MemoryId, MemoryScope } from "./memory.ts";
import type { MemoryHit, SearchTerms } from "./memory-search.ts";
import { searchMemories, snippetLength, toSearchTerms } from "./memory-search.ts";
import {
  agentA,
  call,
  inConversation,
  openSession,
  sqlite,
  startPlugin,
} from "./testing/memory-plugin-fixture.ts";

const seed = { arbitrary: { seed: 7 } };

/** Words of two or more characters, some prefixes of others, with case and unicode to fold. */
const Word = Schema.Literals([
  "deploy",
  "Deploy",
  "deployment",
  "art",
  "Art",
  "start",
  "kestrel",
  "ZÜRICH",
  "zürich",
  "été",
  "42",
]);

/** What separates a page's words: anything that is not a letter, mark or digit. */
const Separator = Schema.Literals([" ", "-", ", ", "\n", "'", " (#12) "]);

const Page = Schema.Struct({
  title: Schema.Array(Word),
  body: Schema.Array(Word),
  separator: Separator,
});

type Page = typeof Page.Type;

const memoriesOf = (
  pages: ReadonlyArray<{ readonly title: string; readonly body: string }>,
): ReadonlyArray<Memory> =>
  pages.map(
    ({ title, body }, index) =>
      new Memory({
        id: MemoryId.make(index + 1),
        scope: MemoryScope.cases.Global.make({}),
        title,
        body,
        pinned: false,
        createdAt: DateTime.makeUnsafe(0),
        updatedAt: DateTime.makeUnsafe(index * 1000),
        lastUsedAt: DateTime.makeUnsafe(0),
      }),
  );

const memoriesOfPages = (pages: ReadonlyArray<Page>) =>
  memoriesOf(
    pages.map(({ title, body, separator }) => ({
      title: title.join(separator),
      body: body.join(separator),
    })),
  );

const termsOf = (query: string): SearchTerms =>
  Option.getOrThrowWith(toSearchTerms(query), () => new Error(`no words in ${query}`));

const lower = (words: ReadonlyArray<string>) => words.map((word) => word.toLowerCase());

/** The oracle: the page has a word that starts with one of the query words. */
const pageMatches = (page: Page, query: ReadonlyArray<string>) =>
  lower([...page.title, ...page.body]).some((word) =>
    lower(query).some((queryWord) => word.startsWith(queryWord)),
  );

const runIn = (words: ReadonlyArray<string>, run: ReadonlyArray<string>) =>
  words.some((_, start) => run.every((word, offset) => words[start + offset] === word));

/** The oracle: the query's words appear in a row in the title or in the body. */
const pageHasPhrase = (page: Page, query: ReadonlyArray<string>) =>
  runIn(lower(page.title), lower(query)) || runIn(lower(page.body), lower(query));

const Search = {
  pages: Schema.Array(Page),
  query: Schema.NonEmptyArray(Word),
  limit: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 20 })),
};

const idsOf = (hits: ReadonlyArray<MemoryHit>) => hits.map((hit) => hit.memory.id);

describe("searchMemories", () => {
  it.prop(
    "finds exactly the pages with a word starting with a query word, up to the limit",
    Search,
    ({ pages, query, limit }) => {
      const hits = searchMemories(memoriesOfPages(pages), termsOf(query.join(" ")), limit);

      const matching = pages.flatMap((page, index) =>
        pageMatches(page, query) ? [index + 1] : [],
      );

      const found = idsOf(hits);

      return (
        found.every((id) => matching.includes(id)) &&
        new Set(found).size === found.length &&
        found.length === Math.min(limit, matching.length)
      );
    },
    seed,
  );

  it.prop(
    "ranks every page with the query's words in a row above every page without them",
    Search,
    ({ pages, query, limit }) => {
      const hits = searchMemories(memoriesOfPages(pages), termsOf(query.join(" ")), limit);

      const phraseIds = pages.flatMap((page, index) =>
        pageHasPhrase(page, query) ? [index + 1] : [],
      );

      const withPhrase = idsOf(hits).map((id) => phraseIds.includes(id));
      const phraseCount = phraseIds.length;
      const firstWithout = withPhrase.indexOf(false);

      return (
        withPhrase.filter(Boolean).length === Math.min(limit, phraseCount) &&
        (firstWithout === -1 || !withPhrase.slice(firstWithout).includes(true))
      );
    },
    seed,
  );

  it("matches words by their start, never inside another word", () => {
    const memories = memoriesOf([
      { title: "Art club", body: "" },
      { title: "", body: "Artwork for the start page" },
      { title: "Start", body: "We start at nine" },
    ]);

    expect(idsOf(searchMemories(memories, termsOf("art"), 5))).toEqual([1, 2]);
  });

  it("ignores one-character words, so an apostrophe adds no word that matches everything", () => {
    const memories = memoriesOf([
      { title: "Ada", body: "Ada's birthday is in May" },
      { title: "Sam", body: "Sam starts on Tuesday" },
      { title: "Tea", body: "Tea at three" },
    ]);

    expect(idsOf(searchMemories(memories, termsOf("Ada's birthday"), 5))).toEqual([1]);
    expect(searchMemories(memories, termsOf("don't"), 5)).toEqual([]);
    expect(toSearchTerms("a b c")).toEqual(Option.none());
  });

  it("keeps combining marks inside a word", () => {
    const memories = memoriesOf([
      { title: "Trip", body: "Flights to İstanbul on Friday" },
      { title: "Snacks", body: "Pistachios" },
    ]);

    expect(idsOf(searchMemories(memories, termsOf("İstanbul"), 5))).toEqual([1]);
  });

  it("finds the phrase across line breaks and hyphens", () => {
    const memories = memoriesOf([
      { title: "", body: "the green-\nlight means go" },
      { title: "Light", body: "green tea" },
    ]);

    expect(idsOf(searchMemories(memories, termsOf("green light"), 5))).toEqual([1, 2]);
  });

  it("ranks by words matched, then title matches, then the most recent update", () => {
    const memories = memoriesOf([
      { title: "deploy", body: "" },
      { title: "", body: "deploy" },
      { title: "", body: "deploy kestrel" },
      { title: "", body: "deploy" },
    ]);

    const hits = searchMemories(memories, termsOf("kestrel deploy"), 5);

    expect(idsOf(hits)).toEqual([3, 1, 4, 2]);
  });

  it("cuts the body to a one-line snippet around the first match", () => {
    const body = `${"intro words\n".repeat(30)}The deploy key lives in 1Password. ${"tail ".repeat(60)}`;
    const [hit] = searchMemories(memoriesOf([{ title: "Keys", body }]), termsOf("DEPLOY"), 5);
    const snippet = hit?.snippet ?? "";

    expect(snippet.startsWith("…")).toBe(true);
    expect(snippet.endsWith("…")).toBe(true);
    expect(snippet).toContain("The deploy key lives in 1Password.");
    expect(snippet).not.toContain("\n");
    expect(snippet.length).toBe(snippetLength + 2);
  });

  it("finds nothing to search for in a query without letters or digits", () => {
    expect(toSearchTerms(' "*" - ( ')).toEqual(Option.none());
  });
});

describe("memory_search", () => {
  it.effect("shows each hit's heading, update day and snippet, best first", () =>
    Effect.gen(function* () {
      const tool = call(yield* startPlugin, inConversation(agentA));

      yield* TestClock.setTime(Date.UTC(2026, 10, 20));
      yield* tool("memory_save", {
        scope: "agent",
        title: "Ada",
        body: "Prefers calls after 10:00 (#412). Staging host is kestrel (#97).",
      });
      yield* TestClock.adjust("1 day");
      yield* tool("memory_save", { scope: "global", title: "Kestrel", body: "A small falcon." });
      yield* tool("memory_save", { scope: "global", title: "Plants", body: "Water on Fridays." });

      const found = yield* tool("memory_search", { query: "staging kestrel" });

      expect(found).toBe(
        [
          "#1 (agent) Ada · updated 2026-11-20",
          "  Prefers calls after 10:00 (#412). Staging host is kestrel (#97).",
          "#2 (global) Kestrel · updated 2026-11-21",
          "  A small falcon.",
        ].join("\n"),
      );
    }).pipe(Effect.provide(sqlite)),
  );

  it.effect("marks a pinned hit as pinned, as memory_list does", () =>
    Effect.gen(function* () {
      const tool = call(yield* startPlugin, inConversation(agentA));

      yield* tool("memory_save", { scope: "agent", title: "Editor", body: "helix", pinned: true });

      const found = yield* tool("memory_search", { query: "helix" });
      const listed = yield* tool("memory_list", {});

      expect(found).toBe("#1 (agent, pinned) Editor · updated 1970-01-01\n  helix");
      expect(found.split("\n")[0]).toBe(listed);
    }).pipe(Effect.provide(sqlite)),
  );

  it.effect("points to transcript_search when nothing matches, and needs a word", () =>
    Effect.gen(function* () {
      const tool = call(yield* startPlugin, inConversation(agentA));

      yield* tool("memory_save", { scope: "agent", title: "Editor", body: "helix" });

      const none = yield* tool("memory_search", { query: "vault code" });
      const empty = yield* Effect.flip(tool("memory_search", { query: " -*( " }));
      const tooMany = yield* Effect.flip(tool("memory_search", { query: "helix", limit: 21 }));

      expect(none).toBe(
        "No Memory matches. transcript_search looks through everything said to and by you.",
      );
      expect(empty.message).toBe("The query has no words to search for.");
      expect(tooMany.message).toContain("Invalid input");
    }).pipe(Effect.provide(sqlite)),
  );

  it.effect("returns 5 hits by default and does not mark Memories used", () =>
    Effect.gen(function* () {
      const registered = yield* startPlugin;
      const tool = call(registered, inConversation(agentA));

      yield* tool("memory_save", { scope: "agent", title: "Kettle 1", body: "descale monthly" });

      for (const n of [2, 3, 4, 5, 6]) {
        yield* TestClock.adjust("1 minute");
        yield* tool("memory_save", { scope: "agent", title: `Kettle ${n}`, body: "x" });
      }

      yield* TestClock.adjust("1 minute");

      const before = yield* openSession(registered, agentA);
      const found = yield* tool("memory_search", { query: "kettle" });
      const descale = yield* tool("memory_search", { query: "descale" });
      const after = yield* openSession(registered, agentA);

      expect(found.split("\n").filter((line) => line.startsWith("#"))).toHaveLength(5);
      expect(descale).toContain("#1 (agent) Kettle 1");
      expect(after).toEqual(before);
    }).pipe(Effect.provide(sqlite)),
  );
});
