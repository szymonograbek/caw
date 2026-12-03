import { msg } from "@lingui/core/macro";
import { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { Schema } from "effect";
import { Head } from "effect/ui";
import { Html } from "effect/ui/html";
import { LoadingPage } from "#components/LoadingPage";
import { i18nFor } from "../../i18n/i18n.ts";
import { LocaleSchema } from "../../i18n/localePrefix.ts";

const copy = {
  loading: msg`Loading`,
};

export const AgentPage = Html.component({
  name: "AgentPage",
  props: Schema.Struct({ locale: LocaleSchema, agentId: AgentId, agentName: Schema.String }),
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: ($) => $.model,
  head: ({ props }) => [Head.title(props.agentName)],
  view: (h) => LoadingPage(h, { label: i18nFor(h.props.locale)._(copy.loading) }),
});
