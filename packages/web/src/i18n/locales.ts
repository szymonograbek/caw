export const sourceLocale = "en" as const;

export const locales = [sourceLocale] as const;

export type Locale = (typeof locales)[number];
