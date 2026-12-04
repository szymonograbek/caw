import { Array, DateTime, Option, Order } from "effect";
import type { Memory } from "./memory.ts";

/** What memory_search looks for, lower-cased. */
export interface SearchTerms {
  /** The query's words of two or more characters, each matched at the start of a word. */
  readonly words: Array.NonEmptyReadonlyArray<string>;
  /** Every word of the query, in order, to find in a row. */
  readonly phrase: Array.NonEmptyReadonlyArray<string>;
}

export interface MemoryHit {
  readonly memory: Memory;
  /** Up to `snippetLength` characters of the body around the first match, `…` where cut. */
  readonly snippet: string;
}

export const snippetLength = 200;

/** How much of the snippet comes before the first match. */
const leadIn = 60;

/** Marks stay in their word, so `İ` (lower-cased to `i` and a combining dot) does not split it. */
const wordPattern = /[\p{L}\p{M}\p{N}]+/gu;

interface Token {
  readonly word: string;
  /** Where the word starts in the text it came from. */
  readonly at: number;
}

const tokenize = (text: string): ReadonlyArray<Token> =>
  Array.fromIterable(text.matchAll(wordPattern)).map((match) => ({
    word: match[0].toLowerCase(),
    at: match.index,
  }));

/** `None` when the query has no word of two or more characters to look for. */
export const toSearchTerms = (query: string): Option.Option<SearchTerms> => {
  const phrase = tokenize(query).map((token) => token.word);
  const longWords = phrase.filter((word) => Array.fromIterable(word).length >= 2);
  const words = Array.dedupe(longWords);

  if (!Array.isReadonlyArrayNonEmpty(words) || !Array.isReadonlyArrayNonEmpty(phrase)) {
    return Option.none();
  }

  return Option.some({ words, phrase });
};

const startsWith = (token: Token, words: ReadonlyArray<string>) =>
  words.some((word) => token.word.startsWith(word));

const hasWord = (tokens: ReadonlyArray<Token>, word: string) =>
  tokens.some((token) => token.word.startsWith(word));

/** Whether `run` appears as consecutive tokens; whatever separates them does not count. */
const hasRun = (tokens: ReadonlyArray<Token>, run: ReadonlyArray<string>) =>
  tokens.some((_, start) => run.every((word, offset) => tokens[start + offset]?.word === word));

interface Ranked {
  readonly memory: Memory;
  readonly hasPhrase: boolean;
  readonly wordsMatched: number;
  readonly titleMatches: number;
  readonly snippet: string;
}

const byRank: Order.Order<Ranked> = Order.combineAll([
  Order.mapInput(Order.flip(Order.Boolean), (ranked: Ranked) => ranked.hasPhrase),
  Order.mapInput(Order.flip(Order.Number), (ranked: Ranked) => ranked.wordsMatched),
  Order.mapInput(Order.flip(Order.Number), (ranked: Ranked) => ranked.titleMatches),
  Order.mapInput(Order.flip(DateTime.Order), (ranked: Ranked) => ranked.memory.updatedAt),
  Order.mapInput(Order.flip(Order.Number), (ranked: Ranked) => ranked.memory.id),
]);

/** `snippetLength` characters of `flat` starting a little before `at`. */
const snippetAround = (flat: string, at: number): string => {
  const start = Math.max(0, Math.min(at - leadIn, flat.length - snippetLength));
  const end = Math.min(flat.length, start + snippetLength);
  const before = start > 0 ? "…" : "";
  const after = end < flat.length ? "…" : "";

  return `${before}${flat.slice(start, end)}${after}`;
};

const rank = (memory: Memory, terms: SearchTerms): Option.Option<Ranked> => {
  const flatBody = memory.body.replace(/\s+/gu, " ").trim();
  const titleTokens = tokenize(memory.title);
  const bodyTokens = tokenize(flatBody);
  const inTitle = terms.words.filter((word) => hasWord(titleTokens, word));
  const inBody = terms.words.filter((word) => hasWord(bodyTokens, word));
  const wordsMatched = new Set([...inTitle, ...inBody]).size;

  if (wordsMatched === 0) {
    return Option.none();
  }

  const firstMatch = Array.findFirst(bodyTokens, (token) => startsWith(token, terms.words));

  return Option.some({
    memory,
    hasPhrase: hasRun(titleTokens, terms.phrase) || hasRun(bodyTokens, terms.phrase),
    wordsMatched,
    titleMatches: inTitle.length,
    snippet: snippetAround(
      flatBody,
      Option.match(firstMatch, { onNone: () => 0, onSome: (token) => token.at }),
    ),
  });
};

/**
 * The Memories with a word that starts with one of the query's words, at most
 * `limit`: those with the query's words in a row first, then by how many query
 * words they contain, how many of those are in the title, and the most
 * recently updated.
 */
export const searchMemories = (
  memories: ReadonlyArray<Memory>,
  terms: SearchTerms,
  limit: number,
): ReadonlyArray<MemoryHit> => {
  const matches = Array.getSomes(memories.map((memory) => rank(memory, terms)));

  return matches
    .toSorted(byRank)
    .slice(0, limit)
    .map(({ memory, snippet }) => ({ memory, snippet }));
};
