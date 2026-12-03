import { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { msg } from "@lingui/core/macro";
import { Schema } from "effect";
import { Html } from "effect/ui/html";
import { Skeleton } from "#components/Skeleton";
import { i18nFor } from "../../../i18n/i18n.ts";
import { LocaleSchema } from "../../../i18n/localePrefix.ts";

const copy = {
  loading: msg`Loading`,
};

export const ChatSheet = Html.component({
  name: "ChatSheet",
  props: Schema.Struct({ locale: LocaleSchema, agentId: AgentId }),
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => Skeleton(h, { label: i18nFor(h.props.locale)._(copy.loading), rows: 2 }),
});
