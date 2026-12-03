import type { Block } from "@caw/plugin-web/dashboard-node";
import { DashboardView } from "@caw/plugin-web/dashboard-node";
import type { I18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { Match, Option } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { BoardColumn, BoardRow, BoardSection } from "#components/Board";
import { Button } from "#components/Button";
import { Crow } from "#components/Crow";
import { FinePrint } from "#components/FinePrint";
import { Hero } from "#components/Hero";
import { parseMarkdown } from "#components/markdown";
import { MarkdownView } from "#components/MarkdownView";
import { ProgressBar } from "#components/ProgressBar";
import { BoardSkeleton } from "#components/Skeleton";
import { ContentTile, LinkTile, ListTile, MetricTile } from "#components/Tile";
import { problemCopy } from "#domain/apiProblem";
import { LoadState } from "#domain/loadState";
import { translateWith } from "../../../i18n/translate.ts";
import { AppRoute } from "../../../routes.ts";

const copy = {
  loading: msg`Loading the dashboard`,
  emptyTitle: msg({ message: "Ask {name} to build your dashboard" }),
  emptyHint: msg({
    message:
      "{name} writes this page for you. Say what you want to keep an eye on, and it puts it here.",
  }),
  suggestion: msg`Build my dashboard: what my agents are working on, and the pages I am writing.`,
  useSuggestion: msg({ message: "Ask {name}" }),
  invalidTitle: msg`The dashboard did not come out right`,
  invalidHint: msg({ message: "Ask {name} to fix it." }),
  whatWentWrong: msg`What went wrong`,
  skipped: msg({
    message: "{count, plural, one {# part did not show} other {# parts did not show}}",
  }),
  loadFailed: msg`The dashboard did not load`,
  retry: msg`Try again`,
};

export interface DashboardOptions<M> {
  readonly board: LoadState<DashboardView>;
  readonly i18n: I18n;
  readonly mainAgentName: string;
  readonly onSuggestion: (text: string) => M;
  readonly onRetry: M;
}

export const dashboardTitle = (board: LoadState<DashboardView>): Option.Option<string> =>
  LoadState.$match(board, {
    Loading: () => Option.none(),
    Failed: () => Option.none(),
    Loaded: ({ value }) =>
      DashboardView.match(value, {
        Empty: () => Option.none(),
        Ready: ({ dashboard }) => Option.some(dashboard.title),
        Invalid: () => Option.none(),
      }),
  });

const lines = (items: ReadonlyArray<string>) =>
  items.map((text, place) => ({ id: `${place}`, text }));

const BlockView = <M>(h: Html.H<M>, block: Block, path: string, i18n: I18n): View.Content<M> => {
  const children = (blocks: ReadonlyArray<Block>): ReadonlyArray<View.Content<M>> =>
    blocks.map((child, place) => BlockView(h, child, `${path}-${place}`, i18n));

  return Match.value(block).pipe(
    Match.tagsExhaustive({
      Section: ({ title, children: blocks }): View.Content<M> =>
        BoardSection(h, { title, children: children(blocks), emphasis: "Lead" }),
      Row: ({ children: blocks }): View.Content<M> => BoardRow(h).children(children(blocks)),
      Metric: ({ label, value, hint }): View.Content<M> =>
        MetricTile(h, { label, value, maybeHint: hint }),
      Text: ({ markdown }): View.Content<M> =>
        ContentTile(h).children(MarkdownView(h, parseMarkdown(markdown))),
      List: ({ title, items }): View.Content<M> => ListTile(h, { title, items: lines(items) }),
      Progress: ({ label, percent }): View.Content<M> =>
        ProgressBar(h, {
          key: `dashboard-progress-${path}`,
          label,
          percent,
          valueText: i18n.number(percent / 100, { style: "percent" }),
        }),
      PageLink: ({ pageId, label }): View.Content<M> =>
        LinkTile(h, { label, href: AppRoute.Page.href({ params: { pageId } }) }),
    }),
  );
};

const ProblemsView = <M>(h: Html.H<M>, summary: string, problems: ReadonlyArray<string>) =>
  problems.length === 0 ? [] : [FinePrint(h, { summary, items: lines(problems) })];

const Art = <M>(h: Html.H<M>) => Crow(h, { ground: "Crimson", size: "Large", isCalling: false });

const EmptyView = <M>(h: Html.H<M>, options: DashboardOptions<M>) => {
  const { i18n, mainAgentName } = options;
  const suggestion = i18n._(copy.suggestion);

  return Hero(h, {
    art: Art(h),
    title: translateWith(i18n, copy.emptyTitle, { name: mainAgentName }),
    subtitle: translateWith(i18n, copy.emptyHint, { name: mainAgentName }),
    content: [
      `“${suggestion}”`,
      Button(h, {
        label: translateWith(i18n, copy.useSuggestion, { name: mainAgentName }),
        variant: "Secondary",
        onPress: options.onSuggestion(suggestion),
        isDisabled: false,
        maybeIcon: Option.none(),
        isWide: false,
      }),
    ],
  });
};

const LoadedView = <M>(h: Html.H<M>, view: DashboardView, options: DashboardOptions<M>) => {
  const { i18n, mainAgentName } = options;

  return DashboardView.match(view, {
    Empty: (): View.Content<M> => EmptyView(h, options),
    Ready: ({ dashboard, problems }): View.Content<M> =>
      BoardColumn(h).children(
        ...dashboard.children.map((block, place) => BlockView(h, block, `${place}`, i18n)),
        ...ProblemsView(
          h,
          i18n._({ ...copy.skipped, values: { count: problems.length } }),
          problems,
        ),
      ),
    Invalid: ({ problems }): View.Content<M> =>
      Hero(h, {
        art: Art(h),
        title: i18n._(copy.invalidTitle),
        subtitle: translateWith(i18n, copy.invalidHint, { name: mainAgentName }),
        content: ProblemsView(h, i18n._(copy.whatWentWrong), problems),
      }),
  });
};

export const Dashboard = <M>(h: Html.H<M>, options: DashboardOptions<M>): View.Content<M> => {
  const { i18n } = options;

  return LoadState.$match(options.board, {
    Loading: (): View.Content<M> => BoardSkeleton(h, { label: i18n._(copy.loading), tiles: 3 }),
    Failed: ({ problem }): View.Content<M> =>
      Hero(h, {
        art: Art(h),
        title: i18n._(copy.loadFailed),
        subtitle: i18n._(problemCopy[problem]),
        content: [
          Button(h, {
            label: i18n._(copy.retry),
            variant: "Secondary",
            onPress: options.onRetry,
            isDisabled: false,
            maybeIcon: Option.some("retry"),
            isWide: false,
          }),
        ],
      }),
    Loaded: ({ value }): View.Content<M> => LoadedView(h, value, options),
  });
};
