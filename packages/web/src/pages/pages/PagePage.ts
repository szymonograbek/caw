import type { PageEntry } from "@caw/plugin-web/page";
import { PageId } from "@caw/plugin-web/page";
import { msg } from "@lingui/core/macro";
import { Array, Layer, Option, Schema } from "effect";
import { Component, Head, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { GetPage } from "#queries/GetPage";
import { ListPages } from "#queries/ListPages";
import { loadedValue, loadStateOf } from "#domain/loadState";
import { PageEditor } from "../../features/pages/components/PageEditor.ts";
import { OpenedPage } from "../../features/pages/domain/editorPage.ts";
import { i18nFor } from "../../i18n/i18n.ts";
import { LocaleSchema } from "../../i18n/localePrefix.ts";
import { CawApi } from "../../services/CawApi.ts";

const copy = {
  page: msg`Page`,
  newPage: msg`New page`,
};

const listedTitle = (entries: ReadonlyArray<PageEntry>, pageId: PageId) =>
  Array.findFirst(entries, (entry) => entry.id === pageId).pipe(Option.map((entry) => entry.title));

const PagePageMessage = UiSchema.TaggedEnum({
  CreatedPage: { pageId: PageId, maybeLeaving: Schema.Option(Router.Attempt) },
});

/** A draft on this page became the Page `pageId`, as the editor reports it. */
export const PagePageEvents = UiSchema.TaggedEnum({
  CreatedPage: { pageId: PageId, maybeLeaving: Schema.Option(Router.Attempt) },
});

/**
 * One Page, or a new Page's draft. When the draft becomes a Page the props change from `New`
 * to `Existing` while the same editor stays open (see `App`).
 */
export const PagePageNoDeps = Html.component({
  name: "PagePage",
  props: Schema.Struct({ locale: LocaleSchema, opened: OpenedPage, mainAgentName: Schema.String }),
  model: Schema.Null,
  message: PagePageMessage,
  events: PagePageEvents,
  queries: {
    page: {
      query: GetPage,
      args: ({ props }) =>
        OpenedPage.match(props.opened, {
          New: () => undefined,
          Reopened: () => undefined,
          Existing: ({ pageId }) => ({ pageId }),
        }),
    },
    pages: { query: ListPages, args: () => ({}) },
  },
}).make({
  init: () => null,
  update: {
    CreatedPage: ($, created) => $.emit(PagePageEvents.CreatedPage(created)),
  },
  head: ({ props, queries }) => {
    const i18n = i18nFor(props.locale);

    const title = OpenedPage.match(props.opened, {
      New: () => Option.some(i18n._(copy.newPage)),
      Reopened: () => Option.some(i18n._(copy.newPage)),
      Existing: ({ pageId }) =>
        loadedValue(loadStateOf(queries.page)).pipe(
          Option.map((page) => page.title),
          Option.orElse(() =>
            Option.flatMap(loadedValue(loadStateOf(queries.pages)), (entries) =>
              listedTitle(entries, pageId),
            ),
          ),
        ),
    });

    return [
      Head.title(
        title.pipe(
          Option.filter((candidate) => candidate.length > 0),
          Option.getOrElse(() => i18n._(copy.page)),
        ),
      ),
    ];
  },
  view: (h) =>
    PageEditor(h, {
      key: "editor",
      props: {
        locale: h.props.locale,
        initialPage: h.props.opened,
        mainAgentName: h.props.mainAgentName,
      },
      onEmit: { CreatedPage: (created) => PagePageMessage.CreatedPage(created) },
    }),
});

export const PagePage = PagePageNoDeps.pipe(
  Component.provide(
    Layer.mergeAll(GetPage.layer, ListPages.layer).pipe(Layer.provide(CawApi.layer)),
  ),
);
