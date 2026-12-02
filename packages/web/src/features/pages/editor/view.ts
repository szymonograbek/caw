import type { PageId, PageWork } from "@caw/plugin-web/page";
import type { I18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { Option, String } from "effect";
import { Submodel } from "foldkit";
import type { Html, HtmlBuilder } from "foldkit/html";
import { i18nFor } from "../../../i18n/i18n.ts";
import type { Locale } from "../../../i18n/locales.ts";
import { translateWith } from "../../../i18n/translate.ts";
import { pageRouter } from "../../../route.ts";
import { problemCopy } from "../../../runtime/api-problem.ts";
import { boardSection } from "../../../ui/board.ts";
import { breadcrumb } from "../../../ui/breadcrumb.ts";
import { button, iconButton } from "../../../ui/button.ts";
import type { CrowGround } from "../../../ui/crow.ts";
import { crow } from "../../../ui/crow.ts";
import { hero } from "../../../ui/hero.ts";
import { hintText } from "../../../ui/hint-text.ts";
import { parseMarkdown } from "../../../ui/markdown/markdown.ts";
import { markdownView } from "../../../ui/markdown/markdown-view.ts";
import { markdownEditor } from "../../../ui/markdown-editor.ts";
import { actionNotice } from "../../../ui/notice.ts";
import { scrollingPage } from "../../../ui/page-layout.ts";
import { segmentedControl } from "../../../ui/segmented-control.ts";
import { pageSkeleton } from "../../../ui/skeleton.ts";
import { statusBanner } from "../../../ui/status-banner.ts";
import { statusText } from "../../../ui/status-text.ts";
import { toolbar } from "../../../ui/toolbar.ts";
import { treeList } from "../../../ui/tree-list.ts";
import { topBar } from "../../../ui/top-bar.ts";
import { workLabel } from "../work-label.ts";
import { Message } from "./message.ts";
import type { Document, Model } from "./model.ts";
import { Draft, draftText, PageState } from "./model.ts";

const copy = {
  untitled: msg`Page`,
  menu: msg`Show navigation`,
  loading: msg`Loading the page`,
  loadFailed: msg`This page did not open`,
  notFound: msg`This page does not exist. It may have been moved or removed.`,
  retry: msg`Try again`,
  path: msg`Where this page sits`,
  editorLabel: msg`Page content`,
  emptyHint: msg({
    message:
      "Write what you need. Mention an agent with @name, or leave it and {name} will find one.",
  }),
  view: msg`View`,
  write: msg`Write`,
  preview: msg`Preview`,
  saved: msg`Saved`,
  unsaved: msg`Unsaved changes`,
  saving: msg`Saving…`,
  notSaved: msg`Not saved`,
  saveFailed: msg({ message: "Your changes are not saved yet. {reason}" }),
  retrySave: msg`Save again`,
  subpages: msg`Subpages`,
  addSubpage: msg`Add subpage`,
};

/** A Page shown around the editor, as the parent lists it. */
type PageLinkInput = Readonly<{ id: PageId; title: string; work: PageWork }>;

/**
 * View inputs reach the runtime as data, so the view looks up its `I18n` from
 * the locale itself. `listedTitle` is the title the Pages list holds, shown
 * while the Page loads, or empty while there is none.
 */
export type ViewInputs = Readonly<{
  locale: Locale;
  mainAgentName: string;
  listedTitle: string;
  ancestors: ReadonlyArray<PageLinkInput>;
  subpages: ReadonlyArray<PageLinkInput>;
  workGround: CrowGround;
}>;

type Context = ViewInputs & Readonly<{ i18n: I18n }>;

const header = (
  title: string,
  maybeStatus: Option.Option<Html>,
  context: Context,
  h: HtmlBuilder<Message>,
) =>
  topBar(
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
      title,
      maybeStatus: Option.none(),
      actions: Option.toArray(maybeStatus),
    },
    h,
  );

const fallbackTitle = (context: Context) =>
  String.isEmpty(context.listedTitle) ? context.i18n._(copy.untitled) : context.listedTitle;

const saveStatus = (draft: Draft, i18n: I18n, h: HtmlBuilder<Message>) =>
  Draft.match(draft, {
    Synced: () => statusText({ text: i18n._(copy.saved), tone: "Quiet" }, h),
    Unsaved: () => statusText({ text: i18n._(copy.unsaved), tone: "Quiet" }, h),
    Saving: () => statusText({ text: i18n._(copy.saving), tone: "Quiet" }, h),
    SaveFailed: () => statusText({ text: i18n._(copy.notSaved), tone: "Problem" }, h),
  });

const saveProblemView = (draft: Draft, i18n: I18n, h: HtmlBuilder<Message>) =>
  Draft.match(draft, {
    Synced: () => [],
    Unsaved: () => [],
    Saving: () => [],
    SaveFailed: ({ problem }) => [
      actionNotice(
        {
          text: translateWith(i18n, copy.saveFailed, { reason: i18n._(problemCopy[problem]) }),
          tone: "Problem",
          actionLabel: i18n._(copy.retrySave),
          onAction: Message.ClickedRetrySave(),
        },
        h,
      ),
    ],
  });

const breadcrumbView = (context: Context, h: HtmlBuilder<Message>) =>
  context.ancestors.length === 0
    ? []
    : [
        breadcrumb(
          {
            label: context.i18n._(copy.path),
            items: context.ancestors.map((page) => ({
              id: page.id,
              label: page.title,
              href: pageRouter({ locale: context.locale, pageId: page.id }),
            })),
          },
          h,
        ),
      ];

const workView = (document: Document, context: Context, h: HtmlBuilder<Message>) =>
  Option.match(workLabel(document.work, context.mainAgentName, context.i18n), {
    onNone: () => [],
    onSome: (text) => [
      statusBanner(
        { text, face: crow({ ground: context.workGround, size: "Small", isCalling: true }, h) },
        h,
      ),
    ],
  });

const modeControl = (document: Document, i18n: I18n, h: HtmlBuilder<Message>) =>
  segmentedControl(
    {
      label: i18n._(copy.view),
      options: [
        {
          id: "Write",
          label: i18n._(copy.write),
          isSelected: document.mode === "Write",
          onClick: Message.ClickedMode({ mode: "Write" }),
        },
        {
          id: "Preview",
          label: i18n._(copy.preview),
          isSelected: document.mode === "Preview",
          onClick: Message.ClickedMode({ mode: "Preview" }),
        },
      ],
    },
    h,
  );

const contentView = (document: Document, context: Context, h: HtmlBuilder<Message>): Html => {
  const text = draftText(document.draft);
  const hint = translateWith(context.i18n, copy.emptyHint, { name: context.mainAgentName });

  if (document.mode === "Preview") {
    return String.isEmpty(String.trim(text))
      ? hintText(hint, h)
      : markdownView(parseMarkdown(text), h);
  }

  return markdownEditor(
    {
      id: "page-editor",
      label: context.i18n._(copy.editorLabel),
      value: text,
      placeholder: hint,
      onInput: (value) => Message.UpdatedDraft({ value }),
    },
    h,
  );
};

const subpagesView = (context: Context, h: HtmlBuilder<Message>) =>
  boardSection(
    {
      title: context.i18n._(copy.subpages),
      children: [
        ...(context.subpages.length === 0
          ? []
          : [
              treeList(
                {
                  label: context.i18n._(copy.subpages),
                  items: context.subpages.map((page) => ({
                    id: page.id,
                    label: page.title,
                    href: pageRouter({ locale: context.locale, pageId: page.id }),
                    maybeStatus: workLabel(page.work, context.mainAgentName, context.i18n),
                    children: [],
                  })),
                },
                h,
              ),
            ]),
        toolbar(
          [
            button(
              {
                label: context.i18n._(copy.addSubpage),
                variant: "Ghost",
                onClick: Message.ClickedAddSubpage(),
                isDisabled: false,
                maybeIcon: Option.some("plus"),
                isWide: false,
              },
              h,
            ),
          ],
          h,
        ),
      ],
    },
    h,
  );

const openView = (document: Document, context: Context, h: HtmlBuilder<Message>) =>
  scrollingPage(
    {
      header: header(
        document.title,
        Option.some(saveStatus(document.draft, context.i18n, h)),
        context,
        h,
      ),
      content: [
        ...breadcrumbView(context, h),
        ...workView(document, context, h),
        toolbar([modeControl(document, context.i18n, h)], h),
        ...saveProblemView(document.draft, context.i18n, h),
        contentView(document, context, h),
        subpagesView(context, h),
      ],
    },
    h,
  );

export const view = Submodel.defineView<Model, Message, ViewInputs>((model, viewInputs, h) => {
  const context: Context = { ...viewInputs, i18n: i18nFor(viewInputs.locale) };

  return PageState.match(model.state, {
    Loading: () =>
      scrollingPage(
        {
          header: header(fallbackTitle(context), Option.none(), context, h),
          content: [
            ...breadcrumbView(context, h),
            pageSkeleton({ label: context.i18n._(copy.loading) }, h),
          ],
        },
        h,
      ),
    Failed: ({ problem }) =>
      scrollingPage(
        {
          header: header(fallbackTitle(context), Option.none(), context, h),
          content: [
            hero(
              {
                art: crow({ ground: "Crimson", size: "Large", isCalling: false }, h),
                title: context.i18n._(copy.loadFailed),
                subtitle: context.i18n._(
                  problem === "NotFound" ? copy.notFound : problemCopy[problem],
                ),
                content: [
                  button(
                    {
                      label: context.i18n._(copy.retry),
                      variant: "Secondary",
                      onClick: Message.ClickedRetryLoad(),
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
          ],
        },
        h,
      ),
    Open: ({ document }) => openView(document, context, h),
  });
});
