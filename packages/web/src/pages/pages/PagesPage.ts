import { ListPages } from "#queries/ListPages";
import type { PageEntry } from "@caw/plugin-web/page";
import type { I18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { Effect, Layer, Option, Schema } from "effect";
import { Command, Component, Head, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "#components/Button";
import { Crow } from "#components/Crow";
import { Hero } from "#components/Hero";
import { ScrollingPage } from "#components/PageLayout";
import { Skeleton } from "#components/Skeleton";
import { TopBar } from "#components/TopBar";
import type { TreeItem } from "#components/TreeList";
import { TreeList } from "#components/TreeList";
import { problemCopy } from "#domain/apiProblem";
import { LoadState, loadStateOf } from "#domain/loadState";
import { NewPageButton } from "../../features/pages/components/NewPageButton.ts";
import { workLabel } from "../../features/pages/components/workLabel.ts";
import type { PageNode } from "../../features/pages/domain/pageTree.ts";
import { pageTree } from "../../features/pages/domain/pageTree.ts";
import { i18nFor } from "../../i18n/i18n.ts";
import type { Locale } from "../../i18n/locales.ts";
import { LocaleSchema } from "../../i18n/localePrefix.ts";
import { AppRoute } from "../../routes.ts";
import { CawApi } from "../../services/CawApi.ts";

const copy = {
  title: msg`Pages`,
  newPage: msg`New page`,
  loading: msg`Loading pages`,
  loadFailed: msg`The pages did not load`,
  retry: msg`Try again`,
  emptyTitle: msg`Write down what you need`,
  emptyHint: msg`A page is Markdown you and your agents write together. Start one, say what you need, and an agent fills it in.`,
  createFirst: msg`Create your first page`,
};

export class ReloadPages extends Command.Service<ReloadPages>()("pages/ReloadPages", {
  invalidates: () => [ListPages],
}) {
  static readonly layer = this.toLayer(() => Effect.void);
}

const PagesPageMessage = UiSchema.TaggedEnum({
  ClickedRetry: {},
});

const treeItem = (node: PageNode, i18n: I18n, mainAgentName: string): TreeItem => ({
  id: node.entry.id,
  label: node.entry.title,
  href: AppRoute.Page.href({ params: { pageId: node.entry.id } }),
  maybeStatus: workLabel(node.entry.work, mainAgentName, i18n),
  children: node.children.map((child) => treeItem(child, i18n, mainAgentName)),
});

const NewTopLevelPage = <M>(
  h: Html.H<M>,
  options: {
    readonly key: string;
    readonly locale: Locale;
    readonly label: string;
    readonly variant: "Primary" | "Secondary";
    readonly align: "Center" | "End";
  },
) =>
  NewPageButton(h, {
    key: options.key,
    props: {
      locale: options.locale,
      maybeParentId: Option.none(),
      label: options.label,
      variant: options.variant,
      align: options.align,
    },
  });

const Art = <M>(h: Html.H<M>) => Crow(h, { ground: "Crimson", size: "Large", isCalling: false });

export const PagesPageNoDeps = Html.component({
  name: "PagesPage",
  props: Schema.Struct({ locale: LocaleSchema, mainAgentName: Schema.String }),
  model: Schema.Struct({}),
  message: PagesPageMessage,
  queries: { pages: { query: ListPages, args: () => ({}) } },
}).make({
  init: () => ({}),
  update: ($, message) =>
    PagesPageMessage.match(message, {
      ClickedRetry: () => $.run(ReloadPages.make()),
    }),
  head: ({ props }) => [Head.title(i18nFor(props.locale)._(copy.title))],
  view: (h) => {
    const i18n = i18nFor(h.props.locale);
    const pages: LoadState<ReadonlyArray<PageEntry>> = loadStateOf(h.queries.pages);

    const content = LoadState.$match(pages, {
      Loading: () => Skeleton(h, { label: i18n._(copy.loading), rows: 4 }),
      Failed: ({ problem }) =>
        Hero(h, {
          art: Art(h),
          title: i18n._(copy.loadFailed),
          subtitle: i18n._(problemCopy[problem]),
          content: [
            Button(h, {
              label: i18n._(copy.retry),
              variant: "Secondary",
              onPress: PagesPageMessage.ClickedRetry(),
              isDisabled: false,
              maybeIcon: Option.some("retry"),
              isWide: false,
            }),
          ],
        }),
      Loaded: ({ value: entries }) =>
        entries.length === 0
          ? Hero(h, {
              art: Art(h),
              title: i18n._(copy.emptyTitle),
              subtitle: i18n._(copy.emptyHint),
              content: [
                NewTopLevelPage(h, {
                  key: "first-page",
                  locale: h.props.locale,
                  label: i18n._(copy.createFirst),
                  variant: "Primary",
                  align: "Center",
                }),
              ],
            })
          : TreeList(h, {
              label: i18n._(copy.title),
              items: pageTree(entries).map((node) => treeItem(node, i18n, h.props.mainAgentName)),
            }),
    });

    return ScrollingPage(h, {
      header: TopBar(h, {
        title: i18n._(copy.title),
        maybeStatus: Option.none(),
        actions: [
          NewTopLevelPage(h, {
            key: "new-page",
            locale: h.props.locale,
            label: i18n._(copy.newPage),
            variant: "Secondary",
            align: "End",
          }),
        ],
      }),
      content: [content],
    });
  },
});

export const PagesPage = PagesPageNoDeps.pipe(
  Component.provide(
    Layer.mergeAll(ListPages.layer, ReloadPages.layer).pipe(Layer.provide(CawApi.layer)),
  ),
);
