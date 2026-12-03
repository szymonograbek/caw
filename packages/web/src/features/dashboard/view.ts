import type { Block } from "@caw/plugin-web/dashboard-node";
import { DashboardView } from "@caw/plugin-web/dashboard-node";
import type { I18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { Match, Option } from "effect";
import { Submodel } from "foldkit";
import type { Html, HtmlBuilder } from "foldkit/html";
import { i18nFor } from "../../i18n/i18n.ts";
import type { Locale } from "../../i18n/locales.ts";
import { translateWith } from "../../i18n/translate.ts";
import { pageRouter } from "../../route.ts";
import { problemCopy } from "../../runtime/api-problem.ts";
import { boardColumn, boardRow, boardSection } from "../../ui/board.ts";
import { button } from "../../ui/button.ts";
import { crow } from "../../ui/crow.ts";
import { finePrint } from "../../ui/fine-print.ts";
import { hero } from "../../ui/hero.ts";
import { parseMarkdown } from "../../ui/markdown/markdown.ts";
import { markdownView } from "../../ui/markdown/markdown-view.ts";
import { progressBar } from "../../ui/progress-bar.ts";
import { boardSkeleton } from "../../ui/skeleton.ts";
import { contentTile, linkTile, listTile, metricTile } from "../../ui/tile.ts";
import { Message } from "./message.ts";
import type { Model } from "./model.ts";
import { Board } from "./model.ts";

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

/** View inputs reach the runtime as data, so the view looks up its `I18n` from the locale itself. */
export type ViewInputs = Readonly<{ locale: Locale; mainAgentName: string }>;

type Context = Readonly<{ i18n: I18n; locale: Locale; mainAgentName: string }>;

/** Lines of the agent's text, keyed by their place: the list is redrawn whole whenever it changes. */
const lines = (items: ReadonlyArray<string>) =>
  items.map((text, place) => ({ id: `${place}`, text }));

const blockView = (block: Block, path: string, context: Context, h: HtmlBuilder<Message>): Html => {
  const children = (blocks: ReadonlyArray<Block>) =>
    blocks.map((child, place) => blockView(child, `${path}-${place}`, context, h));

  return Match.value(block).pipe(
    Match.tagsExhaustive({
      Section: ({ title, children: blocks }) =>
        boardSection({ title, children: children(blocks), emphasis: "Lead" }, h),
      Row: ({ children: blocks }) => boardRow(children(blocks), h),
      Metric: ({ label, value, hint }) => metricTile({ label, value, maybeHint: hint }, h),
      Text: ({ markdown }) => contentTile(markdownView(parseMarkdown(markdown), h), h),
      List: ({ title, items }) => listTile({ title, items: lines(items) }, h),
      Progress: ({ label, percent }) =>
        progressBar(
          {
            id: `dashboard-progress-${path}`,
            label,
            percent,
            valueText: context.i18n.number(percent / 100, { style: "percent" }),
          },
          h,
        ),
      PageLink: ({ pageId, label }) =>
        linkTile({ label, href: pageRouter({ locale: context.locale, pageId }) }, h),
    }),
  );
};

const problemsView = (summary: string, problems: ReadonlyArray<string>, h: HtmlBuilder<Message>) =>
  problems.length === 0 ? [] : [finePrint({ summary, items: lines(problems) }, h)];

const art = (h: HtmlBuilder<Message>) =>
  crow({ ground: "Crimson", size: "Large", isCalling: false }, h);

const emptyView = (context: Context, h: HtmlBuilder<Message>) => {
  const { i18n, mainAgentName } = context;
  const suggestion = i18n._(copy.suggestion);

  return hero(
    {
      art: art(h),
      title: translateWith(i18n, copy.emptyTitle, { name: mainAgentName }),
      subtitle: translateWith(i18n, copy.emptyHint, { name: mainAgentName }),
      content: [
        `“${suggestion}”`,
        button(
          {
            label: translateWith(i18n, copy.useSuggestion, { name: mainAgentName }),
            variant: "Secondary",
            onClick: Message.ClickedSuggestion({ text: suggestion }),
            isDisabled: false,
            maybeIcon: Option.none(),
            isWide: false,
          },
          h,
        ),
      ],
    },
    h,
  );
};

const loadedView = (view: DashboardView, context: Context, h: HtmlBuilder<Message>): Html => {
  const { i18n, mainAgentName } = context;

  return DashboardView.match(view, {
    Empty: () => emptyView(context, h),
    Ready: ({ dashboard, problems }) =>
      boardColumn(
        [
          ...dashboard.children.map((block, place) => blockView(block, `${place}`, context, h)),
          ...problemsView(
            i18n._({ ...copy.skipped, values: { count: problems.length } }),
            problems,
            h,
          ),
        ],
        h,
      ),
    Invalid: ({ problems }) =>
      hero(
        {
          art: art(h),
          title: i18n._(copy.invalidTitle),
          subtitle: translateWith(i18n, copy.invalidHint, { name: mainAgentName }),
          content: problemsView(i18n._(copy.whatWentWrong), problems, h),
        },
        h,
      ),
  });
};

/** The Dashboard's content, without the page around it. */
export const view = Submodel.defineView<Model, Message, ViewInputs>((model, viewInputs, h) => {
  const context: Context = {
    i18n: i18nFor(viewInputs.locale),
    locale: viewInputs.locale,
    mainAgentName: viewInputs.mainAgentName,
  };

  return Board.match(model.board, {
    Loading: () => boardSkeleton({ label: context.i18n._(copy.loading), tiles: 3 }, h),
    Failed: ({ problem }) =>
      hero(
        {
          art: art(h),
          title: context.i18n._(copy.loadFailed),
          subtitle: context.i18n._(problemCopy[problem]),
          content: [
            button(
              {
                label: context.i18n._(copy.retry),
                variant: "Secondary",
                onClick: Message.ClickedRetry(),
                isDisabled: false,
                maybeIcon: Option.some("retry"),
                isWide: false,
              },
              h,
            ),
          ],
        },
        h,
      ),
    Loaded: ({ view: dashboardView }) => loadedView(dashboardView, context, h),
  });
});
