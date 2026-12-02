import { Array, Effect, Option, Schema } from "effect";
import type { Biparser } from "foldkit/route";
import { locales, sourceLocale, type Locale } from "./locales.ts";

export const LocaleSchema = Schema.Literals(locales);

const decodeLocale = Schema.decodeUnknownOption(LocaleSchema);

/** A first path segment that names a locale other than the source one, which has no prefix. */
const prefixedLocale = (segment: string) =>
  Option.filter(decodeLocale(segment), (locale) => locale !== sourceLocale);

/**
 * The optional locale at the start of every page's path: `/pl/agents/…` for a
 * translated locale, `/agents/…` for the source locale. Foldkit's `Route` has
 * no optional segment, so this parser either consumes a locale segment or
 * consumes nothing. `/en/…` is not a page, so the source locale has one URL.
 */
export const localeSegment: Biparser<{ readonly locale: Locale }> = {
  parse: (segments) => {
    const sourceResult = Effect.succeed<[{ readonly locale: Locale }, ReadonlyArray<string>]>([
      { locale: sourceLocale },
      segments,
    ]);

    return Option.match(Option.flatMap(Array.head(segments), prefixedLocale), {
      onNone: () => sourceResult,
      onSome: (locale) => Effect.succeed([{ locale }, Array.drop(segments, 1)]),
    });
  },
  print: ({ locale }, state) =>
    Effect.succeed(
      locale === sourceLocale ? state : { ...state, segments: [...state.segments, locale] },
    ),
};
