import { defineConfig } from "@lingui/cli";
import { formatter } from "@lingui/format-po";
import { locales, sourceLocale } from "./src/i18n/locales.ts";

export default defineConfig({
  sourceLocale,
  locales: [...locales],
  catalogs: [{ path: "<rootDir>/src/locales/{locale}/messages", include: ["src"] }],
  format: formatter({ lineNumbers: false }),
});
