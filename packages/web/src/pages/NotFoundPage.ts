import { msg } from "@lingui/core/macro";
import { Schema } from "effect";
import { Head } from "effect/ui";
import { Html } from "effect/ui/html";
import { CenteredPage } from "#components/ChatLayout";
import { Crow } from "#components/Crow";
import { Hero } from "#components/Hero";
import { i18nFor } from "../i18n/i18n.ts";
import { LocaleSchema } from "../i18n/localePrefix.ts";
import { AppRoute } from "../routes.ts";

const copy = {
  notFound: msg`This page does not exist`,
  notFoundHint: msg`The link may be old, or what it pointed to was removed.`,
  goHome: msg`Go home`,
};

export const NotFoundPage = Html.component({
  name: "NotFoundPage",
  props: Schema.Struct({ locale: LocaleSchema }),
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: ($) => $.model,
  head: ({ props }) => [Head.title(i18nFor(props.locale)._(copy.notFound))],
  view: (h) => {
    const i18n = i18nFor(h.props.locale);

    return CenteredPage(h, {
      header: null,
      content: Hero(h, {
        art: Crow(h, { ground: "Crimson", size: "Large", isCalling: false }),
        title: i18n._(copy.notFound),
        subtitle: i18n._(copy.notFoundHint),
        content: [h.a.attr("href", AppRoute.Home.href()).children(i18n._(copy.goHome))],
      }),
    });
  },
});
