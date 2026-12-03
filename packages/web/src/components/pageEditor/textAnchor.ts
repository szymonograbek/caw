import { Option, Schema } from "effect";

export const TextAnchor = Schema.Struct({
  quote: Schema.NonEmptyString,
  prefix: Schema.String,
  suffix: Schema.String,
});

export type TextAnchor = typeof TextAnchor.Type;

export type TextRange = Readonly<{ from: number; to: number }>;

export const contextLength = 32;

const isLowSurrogate = (code: number) => code >= 0xdc00 && code <= 0xdfff;

const isHighSurrogate = (code: number) => code >= 0xd800 && code <= 0xdbff;

const prefixStart = (text: string, from: number) => {
  const start = Math.max(0, from - contextLength);

  return start > 0 && isLowSurrogate(text.charCodeAt(start)) ? start + 1 : start;
};

const suffixEnd = (text: string, to: number) => {
  const end = Math.min(text.length, to + contextLength);

  return end < text.length && isHighSurrogate(text.charCodeAt(end - 1)) ? end - 1 : end;
};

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
