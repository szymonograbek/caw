import { PageId } from "@caw/plugin-web/page";
import { msg } from "@lingui/core/macro";
import { Schema } from "effect";
import { Head } from "effect/ui";
import { Html } from "effect/ui/html";
import { LoadingPage } from "#components/LoadingPage";
import { i18nFor } from "../../i18n/i18n.ts";
import { LocaleSchema } from "../../i18n/localePrefix.ts";

const copy = {
  page: msg`Page`,
  loading: msg`Loading`,
};

export const PagePage = Html.component({
  name: "PagePage",
  props: Schema.Struct({ locale: LocaleSchema, pageId: PageId }),
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: ($) => $.model,
  head: ({ props }) => [Head.title(i18nFor(props.locale)._(copy.page))],
  view: (h) => LoadingPage(h, { label: i18nFor(h.props.locale)._(copy.loading) }),
});
