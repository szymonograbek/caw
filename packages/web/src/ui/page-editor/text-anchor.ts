import { Option, Schema } from "effect";

/**
 * A stretch of text found again by what it says rather than where it was:
 * the `quote` itself, and up to `contextLength` characters before and after it
 * to tell repeated quotes apart. Text changes around an anchor, so it is found
 * again with `findAnchor` each time the text changes.
 */
export const TextAnchor = Schema.Struct({
  quote: Schema.NonEmptyString,
  prefix: Schema.String,
  suffix: Schema.String,
});

export type TextAnchor = typeof TextAnchor.Type;

/** Where a stretch of text sits, as UTF-16 offsets: `from` before `to`. */
export type TextRange = Readonly<{ from: number; to: number }>;

/** How many characters of context an anchor keeps on each side of its quote. */
export const contextLength = 32;

const isLowSurrogate = (code: number) => code >= 0xdc00 && code <= 0xdfff;

const isHighSurrogate = (code: number) => code >= 0xd800 && code <= 0xdbff;

/** Where the context before `from` starts, never inside an emoji. */
const prefixStart = (text: string, from: number) => {
  const start = Math.max(0, from - contextLength);

  return start > 0 && isLowSurrogate(text.charCodeAt(start)) ? start + 1 : start;
};

/** Where the context after `to` ends, never inside an emoji. */
const suffixEnd = (text: string, to: number) => {
  const end = Math.min(text.length, to + contextLength);

  return end < text.length && isHighSurrogate(text.charCodeAt(end - 1)) ? end - 1 : end;
};

/** The anchor for `range` of `text`; none when the range holds no text. */
export const anchorAt = (text: string, range: TextRange): Option.Option<TextAnchor> => {
  const from = Math.max(0, range.from);
  const to = Math.min(text.length, range.to);

  if (to <= from) {
    return Option.none();
  }

  return Option.some({
    quote: text.slice(from, to),
    prefix: text.slice(Math.min(from, prefixStart(text, from)), from),
    suffix: text.slice(to, Math.max(to, suffixEnd(text, to))),
  });
};

/** How many characters `left` ends with that `right` also ends with. */
const sharedEnd = (left: string, right: string) => {
  let count = 0;

  while (
    count < left.length &&
    count < right.length &&
    left[left.length - 1 - count] === right[right.length - 1 - count]
  ) {
    count += 1;
  }

  return count;
};

/** How many characters `left` starts with that `right` also starts with. */
const sharedStart = (left: string, right: string) => {
  let count = 0;

  while (count < left.length && count < right.length && left[count] === right[count]) {
    count += 1;
  }

  return count;
};

const occurrencesOf = (text: string, quote: string): ReadonlyArray<number> => {
  const found: Array<number> = [];
  let at = text.indexOf(quote);

  while (at !== -1) {
    found.push(at);
    at = text.indexOf(quote, at + 1);
  }

  return found;
};

/**
 * Where `anchor`'s quote sits in `text`: of the places the quote appears
 * exactly, the one whose surrounding text matches the anchor's prefix and
 * suffix best, the first of equals. None when the quote is gone.
 */
export const findAnchor = (text: string, anchor: TextAnchor): Option.Option<TextRange> => {
  const score = (at: number) =>
    sharedEnd(text.slice(Math.max(0, at - anchor.prefix.length), at), anchor.prefix) +
    sharedStart(
      text.slice(at + anchor.quote.length, at + anchor.quote.length + anchor.suffix.length),
      anchor.suffix,
    );

  let best = Option.none<Readonly<{ at: number; score: number }>>();

  for (const at of occurrencesOf(text, anchor.quote)) {
    const candidate = { at, score: score(at) };

    if (Option.isNone(best) || candidate.score > best.value.score) {
      best = Option.some(candidate);
    }
  }

  return Option.map(best, ({ at }) => ({ from: at, to: at + anchor.quote.length }));
};
