import type { I18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { Option } from "effect";
import type { Html, HtmlBuilder } from "foldkit/html";
import { dashboardTitle } from "./features/dashboard/model.ts";
import * as DashboardView from "./features/dashboard/view.ts";
import { busyPages } from "./features/pages/domain/page-tree.ts";
import { entriesOf } from "./features/pages/list/model.ts";
import { workLabel } from "./features/pages/work-label.ts";
import { translateWith } from "./i18n/translate.ts";
import { pageRouter, routeLocale } from "./route.ts";
import { boardSection } from "./ui/board.ts";
import { iconButton } from "./ui/button.ts";
import { hintText } from "./ui/hint-text.ts";
import { scrollingPage, splitPage } from "./ui/page-layout.ts";
import { topBar } from "./ui/top-bar.ts";
import { treeList } from "./ui/tree-list.ts";
import { Message } from "./message.ts";
import type { Model } from "./model.ts";

const copy = {
  home: msg`Home`,
  menu: msg`Show navigation`,
  inProgress: msg`In progress`,
  nothingInProgress: msg`No agent is working on a page right now.`,
  chatWith: msg({ message: "Chat with {name}" }),
};

/** The Pages Agents are busy with, each linking to it with who is doing what. */
const inProgressView = (
  model: Model,
  mainAgentName: string,
  i18n: I18n,
  h: HtmlBuilder<Message>,
): Html => {
  const busy = busyPages(entriesOf(model.pageList));

  return boardSection(
    {
      title: i18n._(copy.inProgress),
      children: [
        busy.length === 0
          ? hintText(i18n._(copy.nothingInProgress), h)
          : treeList(
              {
                label: i18n._(copy.inProgress),
                items: busy.map((entry) => ({
                  id: entry.id,
                  label: entry.title,
                  href: pageRouter({ locale: routeLocale(model.route), pageId: entry.id }),
                  maybeStatus: workLabel(entry.work, mainAgentName, i18n),
                  children: [],
                })),
              },
              h,
            ),
      ],
    },
    h,
  );
};

/** Home: the Dashboard and the Pages in progress, beside the Main Agent's chat. */
export const homeView = (
  model: Model,
  context: Readonly<{ i18n: I18n; mainAgentName: string; chat: Html }>,
  h: HtmlBuilder<Message>,
): Html => {
  const { i18n, mainAgentName } = context;

  return splitPage(
    {
      main: scrollingPage(
        {
          header: topBar(
            {
              narrowAction: iconButton(
                {
                  label: i18n._(copy.menu),
                  icon: "menu",
                  onClick: Message.ClickedMenu(),
                  isDisabled: false,
                  variant: "Ghost",
                },
                h,
              ),
              title: Option.getOrElse(dashboardTitle(model.dashboard), () => i18n._(copy.home)),
              maybeStatus: Option.none(),
              actions: [],
            },
            h,
          ),
          content: [
            h.submodel({
              slotId: "dashboard",
              model: model.dashboard,
              view: DashboardView.view,
              viewInputs: { locale: routeLocale(model.route), mainAgentName },
              toParentMessage: (message) => Message.GotDashboardMessage({ message }),
            }),
            inProgressView(model, mainAgentName, i18n, h),
          ],
        },
        h,
      ),
      side: context.chat,
      sideLabel: translateWith(i18n, copy.chatWith, { name: mainAgentName }),
    },
    h,
  );
};
