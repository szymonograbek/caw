import { PageId } from "@caw/plugin-web/page";
import type { PageEntry } from "@caw/plugin-web/page";
import { msg } from "@lingui/core/macro";
import { Array, Layer, Option, Schema } from "effect";
import { Component, Head } from "effect/ui";
import { Html } from "effect/ui/html";
import { GetPage } from "#queries/GetPage";
import { ListPages } from "#queries/ListPages";
import { loadedValue, loadStateOf } from "#domain/loadState";
import { PageEditor } from "../../features/pages/components/PageEditor.ts";
import { i18nFor } from "../../i18n/i18n.ts";
import { LocaleSchema } from "../../i18n/localePrefix.ts";
import { CawApi } from "../../services/CawApi.ts";

const copy = {
  page: msg`Page`,
};

const listedTitle = (entries: ReadonlyArray<PageEntry>, pageId: PageId) =>
  Array.findFirst(entries, (entry) => entry.id === pageId).pipe(Option.map((entry) => entry.title));

export const PagePageNoDeps = Html.component({
  name: "PagePage",
  props: Schema.Struct({ locale: LocaleSchema, pageId: PageId, mainAgentName: Schema.String }),
  model: Schema.Null,
  message: Schema.Never,
  queries: {
    page: { query: GetPage, args: ({ props }) => ({ pageId: props.pageId }) },
    pages: { query: ListPages, args: () => ({}) },
  },
}).make({
  init: () => null,
  update: ($) => $.model,
  head: ({ props, queries }) => {
    const title = loadedValue(loadStateOf(queries.page)).pipe(
      Option.map((page) => page.title),
      Option.orElse(() =>
        Option.flatMap(loadedValue(loadStateOf(queries.pages)), (entries) =>
          listedTitle(entries, props.pageId),
        ),
      ),
      Option.filter((candidate) => candidate.length > 0),
      Option.getOrElse(() => i18nFor(props.locale)._(copy.page)),
    );

    return [Head.title(title)];
  },
  view: (h) =>
    PageEditor(h, {
      key: h.props.pageId,
      props: {
        locale: h.props.locale,
        pageId: h.props.pageId,
        mainAgentName: h.props.mainAgentName,
      },
    }),
});

export const PagePage = PagePageNoDeps.pipe(
  Component.provide(
    Layer.mergeAll(GetPage.layer, ListPages.layer).pipe(Layer.provide(CawApi.layer)),
  ),
);
