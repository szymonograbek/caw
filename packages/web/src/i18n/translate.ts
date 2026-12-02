import type { I18n, MessageDescriptor } from "@lingui/core";

/** Translates a `msg` descriptor whose message has `{placeholders}`, filling them from `values`. */
export const translateWith = (
  i18n: I18n,
  descriptor: MessageDescriptor,
  values: Readonly<Record<string, string>>,
) => i18n._({ ...descriptor, values });
