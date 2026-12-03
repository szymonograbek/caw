import type { PageId } from "@caw/plugin-web/page";
import { PageWork } from "@caw/plugin-web/page";
import type { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import type { I18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { Array, Option } from "effect";
import type { Document, Html, HtmlBuilder } from "foldkit/html";
import { agentCrowGround } from "./features/agents/agent-crow.ts";
import { Page as ChatPage } from "./features/chat/model.ts";
import type { Model as ChatModel } from "./features/chat/model.ts";
import * as ChatView from "./features/chat/view.ts";
import * as NewAgentView from "./features/new-agent/view.ts";
import {
  ancestorsOf,
  flattenTree,
  pageTree,
  subpagesOf,
} from "./features/pages/domain/page-tree.ts";
import { mentionAgent } from "./features/pages/domain/mention-agent.ts";
import { PageState } from "./features/pages/editor/model.ts";
import type { Model as EditorModel } from "./features/pages/editor/model.ts";
import * as EditorView from "./features/pages/editor/view.ts";
import { entriesOf } from "./features/pages/list/model.ts";
import * as PageListView from "./features/pages/list/view.ts";
import * as NewPageView from "./features/pages/new-page/view.ts";
import { homeView } from "./home-view.ts";
import { i18nFor } from "./i18n/i18n.ts";
import { AppRoute, homeRouter, routeLocale } from "./route.ts";
import { problemCopy } from "./runtime/api-problem.ts";
import { appShell } from "./ui/app-shell.ts";
import { button, iconButton } from "./ui/button.ts";
import { centeredPage } from "./ui/chat-layout.ts";
import { crow } from "./ui/crow.ts";
import type { CrowGround } from "./ui/crow.ts";
import { hero } from "./ui/hero.ts";
import { skeleton } from "./ui/skeleton.ts";
import { topBar } from "./ui/top-bar.ts";
import { Message } from "./message.ts";
import type { Model } from "./model.ts";
import { agentsOf, MainAgent, mainAgentOf } from "./model.ts";
import { sidebarView } from "./sidebar-view.ts";

const copy = {
  appName: msg`Caw`,
  navigation: msg`Navigation`,
  menu: msg`Show navigation`,
  agentFallback: msg`Agent`,
  pages: msg`Pages`,
  page: msg`Page`,
  loading: msg`Loading`,
  unreachable: msg`Caw is not answering`,
  retry: msg`Try again`,
  notFound: msg`This page does not exist`,
  notFoundHint: msg`The link may be old, or what it pointed to was removed.`,
  goHome: msg`Go home`,
};

/** The Main Agent counts too: `GET /main` may create it after the Agent list loaded. */
const agentOf = (model: Model, agentId: AgentId) =>
  Array.findFirst(
    [...Option.toArray(mainAgentOf(model)), ...agentsOf(model)],
    (agent) => agent.id === agentId,
  );

const agentName = (model: Model, agentId: AgentId, i18n: I18n) =>
  agentOf(model, agentId).pipe(
    Option.map((agent) => agent.name),
    Option.getOrElse(() => i18n._(copy.agentFallback)),
  );

/** The Main Agent's name; Caw names it "Caw" when it creates it. */
const mainAgentName = (model: Model, i18n: I18n) =>
  Option.match(mainAgentOf(model), {
    onNone: () => i18n._(copy.appName),
    onSome: (agent) => agent.name,
  });

const crowGround = (model: Model, agentId: AgentId): CrowGround =>
  agentCrowGround(agentsOf(model), agentId);

const pageHeader = (title: string, i18n: I18n, h: HtmlBuilder<Message>) =>
  topBar(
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
      title,
      maybeStatus: Option.none(),
      actions: [],
    },
    h,
  );

const heroPage = (
  config: Readonly<{ title: string; subtitle: string; content: ReadonlyArray<Html> }>,
  i18n: I18n,
  h: HtmlBuilder<Message>,
) =>
  centeredPage(
    {
      header: pageHeader(i18n._(copy.appName), i18n, h),
      content: hero(
        { ...config, art: crow({ ground: "Crimson", size: "Large", isCalling: false }, h) },
        h,
      ),
    },
    h,
  );

const loadingPage = (i18n: I18n, h: HtmlBuilder<Message>) =>
  centeredPage(
    {
      header: pageHeader(i18n._(copy.appName), i18n, h),
      content: skeleton({ label: i18n._(copy.loading), rows: 2 }, h),
    },
    h,
  );

const notFoundView = (model: Model, i18n: I18n, h: HtmlBuilder<Message>) =>
  heroPage(
    {
      title: i18n._(copy.notFound),
      subtitle: i18n._(copy.notFoundHint),
      content: [
        h.a([h.Href(homeRouter({ locale: routeLocale(model.route) }))], [i18n._(copy.goHome)]),
      ],
    },
    i18n,
    h,
  );

const chatSlot = (model: Model, chat: ChatModel, i18n: I18n, h: HtmlBuilder<Message>) =>
  h.submodel({
    slotId: `chat-${chat.agentId}`,
    model: chat,
    view: ChatView.view,
    viewInputs: {
      locale: routeLocale(model.route),
      agentName: agentName(model, chat.agentId, i18n),
      maybeAgentDescription: Option.flatMap(
        agentOf(model, chat.agentId),
        (agent) => agent.description,
      ),
      ground: crowGround(model, chat.agentId),
    },
    toParentMessage: (message) => Message.GotChatMessage({ message }),
  });

/**
 * The open chat, or, while it is still opening, the chat before it. Anything
 * done on the leaving chat in that moment reaches the opening one, which ignores it.
 */
const chatView = (model: Model, i18n: I18n, h: HtmlBuilder<Message>) =>
  Option.match(model.maybeChat, {
    onNone: () => loadingPage(i18n, h),
    onSome: (chat) =>
      ChatPage.guards.Opening(chat.page)
        ? chatSlot(
            model,
            Option.getOrElse(model.maybeLeavingChat, () => chat),
            i18n,
            h,
          )
        : chatSlot(model, chat, i18n, h),
  });

/** The Main Agent's chat on Home, once Caw has named the Main Agent. */
const mainChatView = (model: Model, i18n: I18n, h: HtmlBuilder<Message>) =>
  MainAgent.match(model.mainAgent, {
    Loading: () => loadingPage(i18n, h),
    Failed: ({ problem }) =>
      heroPage(
        {
          title: i18n._(copy.unreachable),
          subtitle: i18n._(problemCopy[problem]),
          content: [
            button(
              {
                label: i18n._(copy.retry),
                variant: "Secondary",
                onClick: Message.ClickedRetryAgents(),
                isDisabled: false,
                maybeIcon: Option.some("retry"),
                isWide: false,
              },
              h,
            ),
          ],
        },
        i18n,
        h,
      ),
    Loaded: () => chatView(model, i18n, h),
  });

/** The crow of whoever works on a Page: the named Agent, or the Main Agent while it reads. */
const workGround = (model: Model, page: EditorModel): CrowGround =>
  PageState.match(page.state, {
    Loading: (): CrowGround => "Crimson",
    Failed: (): CrowGround => "Crimson",
    Open: ({ document }) =>
      PageWork.match(document.work, {
        Idle: (): CrowGround => "Crimson",
        Reading: () =>
          Option.match(mainAgentOf(model), {
            onNone: (): CrowGround => "Crimson",
            onSome: (agent) => crowGround(model, agent.id),
          }),
        Working: ({ agentId }) => crowGround(model, agentId),
      }),
  });

const linkInput = (entry: Readonly<{ id: PageId; title: string; work: PageWork }>) => ({
  id: entry.id,
  title: entry.title,
  work: entry.work,
});

const listedTitle = (model: Model, pageId: PageId) =>
  Array.findFirst(entriesOf(model.pageList), (entry) => entry.id === pageId).pipe(
    Option.map((entry) => entry.title),
    Option.getOrElse(() => ""),
  );

const editorView = (model: Model, i18n: I18n, h: HtmlBuilder<Message>) =>
  Option.match(model.maybePage, {
    onNone: () => loadingPage(i18n, h),
    onSome: (page) => {
      const entries = entriesOf(model.pageList);

      return h.submodel({
        slotId: `page-${page.pageId}`,
        model: page,
        view: EditorView.view,
        viewInputs: {
          locale: routeLocale(model.route),
          mainAgentName: mainAgentName(model, i18n),
          agents: agentsOf(model).map(mentionAgent),
          grounds: agentsOf(model).map((agent) => ({
            agentId: agent.id,
            ground: crowGround(model, agent.id),
          })),
          listedTitle: listedTitle(model, page.pageId),
          ancestors: ancestorsOf(entries, page.pageId).map(linkInput),
          subpages: subpagesOf(entries, page.pageId).map(linkInput),
          workGround: workGround(model, page),
        },
        toParentMessage: (message) => Message.GotEditorMessage({ message }),
      });
    },
  });

const openPageTitle = (model: Model, pageId: PageId, i18n: I18n) =>
  Option.flatMap(model.maybePage, (page) =>
    PageState.match(page.state, {
      Loading: () => Option.none<string>(),
      Failed: () => Option.none<string>(),
      Open: ({ document }) => Option.some(document.title),
    }),
  ).pipe(
    Option.orElse(() => Option.some(listedTitle(model, pageId))),
    Option.filter((title) => title.length > 0),
    Option.getOrElse(() => i18n._(copy.page)),
  );

const pageTitle = (model: Model, i18n: I18n) => {
  const appName = i18n._(copy.appName);

  return AppRoute.match(model.route, {
    Home: () => appName,
    Pages: () => `${i18n._(copy.pages)} · ${appName}`,
    Page: ({ pageId }) => `${openPageTitle(model, pageId, i18n)} · ${appName}`,
    Agent: ({ agentId }) => `${agentName(model, agentId, i18n)} · ${appName}`,
    NotFound: () => `${i18n._(copy.notFound)} · ${appName}`,
  });
};

export const view = (model: Model, h: HtmlBuilder<Message>): Document => {
  const locale = routeLocale(model.route);
  const i18n = i18nFor(locale);

  const main = AppRoute.match(model.route, {
    Home: () =>
      homeView(
        model,
        { i18n, mainAgentName: mainAgentName(model, i18n), chat: mainChatView(model, i18n, h) },
        h,
      ),
    Pages: () =>
      h.submodel({
        slotId: "pages",
        model: model.pageList,
        view: PageListView.view,
        viewInputs: { locale, mainAgentName: mainAgentName(model, i18n) },
        toParentMessage: (message) => Message.GotPageListMessage({ message }),
      }),
    Page: () => editorView(model, i18n, h),
    Agent: () => chatView(model, i18n, h),
    NotFound: () => notFoundView(model, i18n, h),
  });

  return {
    title: pageTitle(model, i18n),
    lang: locale,
    body: h.div(
      [],
      [
        appShell(
          {
            sidebarLabel: i18n._(copy.navigation),
            sidebar: sidebarView(model, i18n, h),
            sidebarVisibility: model.sidebar,
            sidebarLayout: model.sidebarLayout,
            onDismissSidebar: Message.ClickedDismissSidebar(),
            main,
          },
          h,
        ),
        h.submodel({
          slotId: "new-agent",
          model: model.newAgent,
          view: NewAgentView.view,
          viewInputs: { locale },
          toParentMessage: (message) => Message.GotNewAgentMessage({ message }),
        }),
        h.submodel({
          slotId: "new-page",
          model: model.newPage,
          view: NewPageView.view,
          viewInputs: {
            locale,
            parents: flattenTree(pageTree(entriesOf(model.pageList))).map(({ entry, depth }) => ({
              id: entry.id,
              title: entry.title,
              depth,
            })),
          },
          toParentMessage: (message) => Message.GotNewPageMessage({ message }),
        }),
      ],
    ),
  };
};
