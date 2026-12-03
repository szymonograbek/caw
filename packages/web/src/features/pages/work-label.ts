import type { PageWork } from "@caw/plugin-web/page";
import { PageWork as PageWorkCases } from "@caw/plugin-web/page";
import type { I18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { Option } from "effect";
import { translateWith } from "../../i18n/translate.ts";

const copy = {
  reading: msg({ message: "{name} is reading" }),
  working: msg({ message: "{name} is working" }),
};

/** What an Agent is doing with a Page, in a few words, or none while nobody is. */
export const workLabel = (
  work: PageWork,
  mainAgentName: string,
  i18n: I18n,
): Option.Option<string> =>
  PageWorkCases.match(work, {
    Idle: () => Option.none(),
    Reading: () => Option.some(translateWith(i18n, copy.reading, { name: mainAgentName })),
    Working: ({ agentName }) => Option.some(translateWith(i18n, copy.working, { name: agentName })),
  });
