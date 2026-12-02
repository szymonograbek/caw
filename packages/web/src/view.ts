import type { I18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { Array, Option } from "effect";
import type { Document, Html, HtmlBuilder } from "foldkit/html";
import type { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { Page as ChatPage } from "./features/chat/model.ts";
import type { Model as ChatModel } from "./features/chat/model.ts";
import * as ChatView from "./features/chat/view.ts";
import * as NewAgentView from "./features/new-agent/view.ts";
import { i18nFor } from "./i18n/i18n.ts";
import { AppRoute, homeRouter, routeLocale } from "./route.ts";
import { problemCopy } from "./runtime/api-problem.ts";
import { appShell } from "./ui/app-shell.ts";
import { button, iconButton } from "./ui/button.ts";
import { centeredPage } from "./ui/chat-layout.ts";
import { agentCrowGround } from "./features/agents/agent-crow.ts";
import { crow } from "./ui/crow.ts";
import type { CrowGround } from "./ui/crow.ts";
import { hero } from "./ui/hero.ts";
import { skeleton } from "./ui/skeleton.ts";
import { topBar } from "./ui/top-bar.ts";
import { Message } from "./message.ts";
import type { Model } from "./model.ts";
import { AgentList } from "./model.ts";
import { sidebarView } from "./sidebar-view.ts";

const copy = {
  appName: msg`Caw`,
  agents: msg`Agents`,
  menu: msg`Show agents`,
  agentFallback: msg`Agent`,
  loading: msg`Loading`,
  welcome: msg`Talk to your agents`,
  welcomeHint: msg`Create an agent to start. It remembers what you tell it, across sessions.`,
  createFirst: msg`Create your first agent`,
  unreachable: msg`Caw is not answering`,
  retry: msg`Try again`,
  notFound: msg`This page does not exist`,
  notFoundHint: msg`The link may be old, or the agent was removed.`,
  goHome: msg`Go to your agents`,
};

const agentName = (model: Model, agentId: AgentId, i18n: I18n) =>
  AgentList.match(model.agentList, {
    Loading: () => Option.none<string>(),
    Failed: () => Option.none<string>(),
    Loaded: ({ agents }) =>
      Option.map(
        Array.findFirst(agents, (agent) => agent.id === agentId),
        (agent) => agent.name,
      ),
  }).pipe(Option.getOrElse(() => i18n._(copy.agentFallback)));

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

const homeView = (model: Model, i18n: I18n, h: HtmlBuilder<Message>): Html =>
  AgentList.match(model.agentList, {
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
    Loaded: ({ agents }) =>
      agents.length === 0
        ? heroPage(
            {
              title: i18n._(copy.welcome),
              subtitle: i18n._(copy.welcomeHint),
              content: [
                button(
                  {
                    label: i18n._(copy.createFirst),
                    variant: "Primary",
                    onClick: Message.ClickedNewAgent(),
                    isDisabled: false,
                    maybeIcon: Option.some("plus"),
                    isWide: false,
                  },
                  h,
                ),
              ],
            },
            i18n,
            h,
          )
        : loadingPage(i18n, h),
    Loading: () => loadingPage(i18n, h),
  });

/** Home while the agents load, and for the moment before it forwards to the first one. */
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

const chatGround = (model: Model, agentId: AgentId) =>
  AgentList.match(model.agentList, {
    Loading: (): CrowGround => "Crimson",
    Failed: (): CrowGround => "Crimson",
    Loaded: ({ agents }) => agentCrowGround(agents, agentId),
  });

const chatSlot = (model: Model, chat: ChatModel, i18n: I18n, h: HtmlBuilder<Message>) =>
  h.submodel({
    slotId: `chat-${chat.agentId}`,
    model: chat,
    view: ChatView.view,
    viewInputs: {
      locale: routeLocale(model.route),
      agentName: agentName(model, chat.agentId, i18n),
      ground: chatGround(model, chat.agentId),
    },
    toParentMessage: (message) => Message.GotChatMessage({ message }),
  });

/**
 * The route's chat, or, while it is still opening, the chat before it. Anything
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

const pageTitle = (model: Model, i18n: I18n) =>
  AppRoute.match(model.route, {
    Home: () => i18n._(copy.appName),
    Agent: ({ agentId }) => `${agentName(model, agentId, i18n)} · ${i18n._(copy.appName)}`,
    NotFound: () => `${i18n._(copy.notFound)} · ${i18n._(copy.appName)}`,
  });

export const view = (model: Model, h: HtmlBuilder<Message>): Document => {
  const locale = routeLocale(model.route);
  const i18n = i18nFor(locale);

  const main = AppRoute.match(model.route, {
    Home: () => homeView(model, i18n, h),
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
            sidebarLabel: i18n._(copy.agents),
            sidebar: sidebarView(model, i18n, h),
            sidebarVisibility: model.sidebar,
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
      ],
    ),
  };
};
