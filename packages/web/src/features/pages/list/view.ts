import type { I18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { Option } from "effect";
import { Submodel } from "foldkit";
import type { Html, HtmlBuilder } from "foldkit/html";
import { i18nFor } from "../../../i18n/i18n.ts";
import type { Locale } from "../../../i18n/locales.ts";
import { pageRouter } from "../../../route.ts";
import { problemCopy } from "../../../runtime/api-problem.ts";
import { button, iconButton } from "../../../ui/button.ts";
import { crow } from "../../../ui/crow.ts";
import { hero } from "../../../ui/hero.ts";
import { scrollingPage } from "../../../ui/page-layout.ts";
import { skeleton } from "../../../ui/skeleton.ts";
import { topBar } from "../../../ui/top-bar.ts";
import type { TreeItem } from "../../../ui/tree-list.ts";
import { treeList } from "../../../ui/tree-list.ts";
import type { PageNode } from "../domain/page-tree.ts";
import { pageTree } from "../domain/page-tree.ts";
import { workLabel } from "../work-label.ts";
import { Message } from "./message.ts";
import type { Model } from "./model.ts";
import { PageList } from "./model.ts";

const copy = {
  title: msg`Pages`,
  menu: msg`Show navigation`,
  newPage: msg`New page`,
  loading: msg`Loading pages`,
  loadFailed: msg`The pages did not load`,
  retry: msg`Try again`,
  emptyTitle: msg`Write down what you need`,
  emptyHint: msg`A page is Markdown you and your agents write together. Start one, say what you need, and an agent fills it in.`,
  createFirst: msg`Create your first page`,
};

/** View inputs reach the runtime as data, so the view looks up its `I18n` from the locale itself. */
export type ViewInputs = Readonly<{ locale: Locale; mainAgentName: string }>;

type Context = Readonly<{ i18n: I18n; locale: Locale; mainAgentName: string }>;

const treeItem = (node: PageNode, context: Context): TreeItem => ({
  id: node.entry.id,
  label: node.entry.title,
  href: pageRouter({ locale: context.locale, pageId: node.entry.id }),
  maybeStatus: workLabel(node.entry.work, context.mainAgentName, context.i18n),
  children: node.children.map((child) => treeItem(child, context)),
});

const newPageButton = (i18n: I18n, variant: "Primary" | "Secondary", h: HtmlBuilder<Message>) =>
  button(
    {
      label: i18n._(variant === "Primary" ? copy.createFirst : copy.newPage),
      variant,
      onClick: Message.ClickedNewPage(),
      isDisabled: false,
      maybeIcon: Option.some("plus"),
      isWide: false,
    },
    h,
  );

const art = (h: HtmlBuilder<Message>) =>
  crow({ ground: "Crimson", size: "Large", isCalling: false }, h);

const contentView = (model: Model, context: Context, h: HtmlBuilder<Message>): Html => {
  const { i18n } = context;

  return PageList.match(model.list, {
    Loading: () => skeleton({ label: i18n._(copy.loading), rows: 4 }, h),
    Failed: ({ problem }) =>
      hero(
        {
          art: art(h),
          title: i18n._(copy.loadFailed),
          subtitle: i18n._(problemCopy[problem]),
          content: [
            button(
              {
                label: i18n._(copy.retry),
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
    Loaded: ({ entries }) =>
      entries.length === 0
        ? hero(
            {
              art: art(h),
              title: i18n._(copy.emptyTitle),
              subtitle: i18n._(copy.emptyHint),
              content: [newPageButton(i18n, "Primary", h)],
            },
            h,
          )
        : treeList(
            {
              label: i18n._(copy.title),
              items: pageTree(entries).map((node) => treeItem(node, context)),
            },
            h,
          ),
  });
};

/** The Pages index: every Page in its tree, with who is working on it. */
export const view = Submodel.defineView<Model, Message, ViewInputs>((model, viewInputs, h) => {
  const context: Context = {
    i18n: i18nFor(viewInputs.locale),
    locale: viewInputs.locale,
    mainAgentName: viewInputs.mainAgentName,
  };

  return scrollingPage(
    {
      header: topBar(
        {
          narrowAction: iconButton(
            {
              label: context.i18n._(copy.menu),
              icon: "menu",
              onClick: Message.ClickedMenu(),
              isDisabled: false,
              variant: "Ghost",
            },
            h,
          ),
          title: context.i18n._(copy.title),
          maybeStatus: Option.none(),
          actions: [newPageButton(context.i18n, "Secondary", h)],
        },
        h,
      ),
      content: [contentView(model, context, h)],
    },
    h,
  );
});
