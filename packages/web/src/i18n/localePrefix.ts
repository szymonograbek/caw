import { Array, Option, Schema } from "effect";
import { locales, sourceLocale, type Locale } from "./locales.ts";

export const LocaleSchema = Schema.Literals(locales);

const decodeLocale = Schema.decodeUnknownOption(LocaleSchema);

const prefixedLocale = (segment: string): Option.Option<Locale> =>
  Option.filter(decodeLocale(segment), (locale) => locale !== sourceLocale);

export const isPrefixedLocale = (segment: string): boolean =>
  Option.isSome(prefixedLocale(segment));

export const localeOfPath = (pathname: string): Locale =>
  Array.get(pathname.split("/"), 1).pipe(
    Option.flatMap(prefixedLocale),
    Option.getOrElse((): Locale => sourceLocale),
  );

export const localeBase = (locale: Locale): string =>
  locale === sourceLocale ? "" : ["", locale].join("/");
