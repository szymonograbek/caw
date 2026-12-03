import type { I18n, MessageDescriptor } from "@lingui/core";

export const translateWith = (
  i18n: I18n,
  descriptor: MessageDescriptor,
  values: Readonly<Record<string, string>>,
) => i18n._({ ...descriptor, values });
