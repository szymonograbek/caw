import type { I18n, Messages } from "@lingui/core";
import { setupI18n } from "@lingui/core";
import { Record } from "effect";
import { messages as en } from "../locales/en/messages.po";
import type { Locale } from "./locales.ts";

const catalogs = { en } satisfies { readonly [L in Locale]: Messages };

const instances = Record.map(catalogs, (messages, locale) =>
  setupI18n({ locale, messages: { [locale]: messages } }),
);

/** The `I18n` a view translates with; one per locale, never the global instance. */
export const i18nFor = (locale: Locale): I18n => instances[locale];
