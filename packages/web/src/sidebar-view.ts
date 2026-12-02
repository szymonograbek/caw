import type { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import type { I18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import * as stylex from "@stylexjs/stylex";
import { Option } from "effect";
import type { Html, HtmlBuilder } from "foldkit/html";
import { agentRouter, AppRoute, homeRouter, pagesRouter, routeLocale } from "./route.ts";
import { problemCopy } from "./runtime/api-problem.ts";
import { agentCrowGround } from "./features/agents/agent-crow.ts";
import type { AgentSummary } from "@caw/plugin-web/web-agent";
import type { SidebarLayout } from "./ui/app-shell.ts";
import { brand } from "./ui/brand.ts";
import { button, iconButton, sidebarButton } from "./ui/button.ts";
import { className } from "./ui/class-name.ts";
import { crow } from "./ui/crow.ts";
import { icon } from "./ui/icon.ts";
import { navList } from "./ui/nav-list.ts";
import { skeleton } from "./ui/skeleton.ts";
import { breakpoint, color, font, space } from "./ui/tokens.stylex.ts";
import { Message } from "./message.ts";
import type { Model } from "./model.ts";
import { AgentList, MainAgent, mainAgentOf } from "./model.ts";

const copy = {
  wordmark: msg`Caw`,
  hide: msg`Hide navigation`,
  collapse: msg`Collapse sidebar`,
  expand: msg`Expand sidebar`,
  workspace: msg`Workspace`,
  home: msg`Home`,
  pages: msg`Pages`,
  newAgent: msg`New agent`,
  agents: msg`Agents`,
  loading: msg`Loading agents`,
  none: msg`No other agents yet.`,
  retry: msg`Try again`,
};

const styles = stylex.create({
  status: {
    margin: space.none,
    gap: space.sm,
    paddingInline: space.sm,
    color: color.muted,
    display: "flex",
    flexDirection: "column",
    fontSize: font.sizeSm,
    lineHeight: font.lineBody,
  },
  railHidden: {
    display: { default: "none", [breakpoint.narrow]: "flex" },
  },
});

type Section = "Home" | "Pages" | "None";

/** Which workspace link the route sits under. */
const currentSection = (model: Model): Section =>
  AppRoute.match(model.route, {
    Home: (): Section => "Home",
    Pages: (): Section => "Pages",
    Page: (): Section => "Pages",
    Agent: (): Section => "None",
    NotFound: (): Section => "None",
  });

const currentAgentId = (model: Model) =>
  AppRoute.match(model.route, {
    Home: () => Option.none<AgentId>(),
    Pages: () => Option.none<AgentId>(),
    Page: () => Option.none<AgentId>(),
    Agent: ({ agentId }) => Option.some(agentId),
    NotFound: () => Option.none<AgentId>(),
  });

const workspaceNav = (model: Model, i18n: I18n, h: HtmlBuilder<Message>) => {
  const locale = routeLocale(model.route);
  const section = currentSection(model);

  return navList(
    {
      heading: i18n._(copy.workspace),
      layout: model.sidebarLayout,
      items: [
        {
          id: "home",
          label: i18n._(copy.home),
          href: homeRouter({ locale }),
          isCurrent: section === "Home",
          leading: icon("home", "Regular", h),
          maybeDetail: Option.none(),
        },
        {
          id: "pages",
          label: i18n._(copy.pages),
          href: pagesRouter({ locale }),
          isCurrent: section === "Pages",
          leading: icon("page", "Regular", h),
          maybeDetail: Option.none(),
        },
      ],
    },
    h,
  );
};

const retryButton = (layout: SidebarLayout, i18n: I18n, h: HtmlBuilder<Message>) =>
  layout === "Rail"
    ? iconButton(
        {
          label: i18n._(copy.retry),
          icon: "retry",
          onClick: Message.ClickedRetryAgents(),
          isDisabled: false,
          variant: "Ghost",
        },
        h,
      )
    : button(
        {
          label: i18n._(copy.retry),
          variant: "Secondary",
          onClick: Message.ClickedRetryAgents(),
          isDisabled: false,
          maybeIcon: Option.some("retry"),
          isWide: false,
        },
        h,
      );

/** The Agents besides the Main Agent, whose chat is on Home. */
const agentsNav = (
  model: Model,
  agents: ReadonlyArray<AgentSummary>,
  i18n: I18n,
  h: HtmlBuilder<Message>,
): Html => {
  const isRail = model.sidebarLayout === "Rail";
  const maybeMainId = Option.map(mainAgentOf(model), (agent) => agent.id);
  const others = agents.filter((agent) => !Option.contains(maybeMainId, agent.id));

  if (others.length === 0) {
    return h.p(
      [h.Class(className(styles.status, isRail && styles.railHidden))],
      [i18n._(copy.none)],
    );
  }

  return navList(
    {
      heading: i18n._(copy.agents),
      layout: model.sidebarLayout,
      items: others.map((agent) => ({
        id: agent.id,
        label: agent.name,
        href: agentRouter({ locale: routeLocale(model.route), agentId: agent.id }),
        isCurrent: Option.contains(currentAgentId(model), agent.id),
        leading: crow(
          { ground: agentCrowGround(agents, agent.id), size: "Small", isCalling: false },
          h,
        ),
        maybeDetail: agent.description,
      })),
    },
    h,
  );
};

const agentsView = (model: Model, i18n: I18n, h: HtmlBuilder<Message>): Html => {
  const loading = skeleton({ label: i18n._(copy.loading), rows: 3 }, h);

  return AgentList.match(model.agentList, {
    Loading: () => loading,
    Failed: ({ problem }) =>
      h.div(
        [h.Class(className(styles.status))],
        [
          h.p(
            [h.Class(className(model.sidebarLayout === "Rail" && styles.railHidden))],
            [i18n._(problemCopy[problem])],
          ),
          retryButton(model.sidebarLayout, i18n, h),
        ],
      ),
    // The list waits for the Main Agent, so its crow never shows for a moment before leaving.
    Loaded: ({ agents }) =>
      MainAgent.guards.Loading(model.mainAgent) ? loading : agentsNav(model, agents, i18n, h),
  });
};

const layoutToggle = (model: Model, i18n: I18n, h: HtmlBuilder<Message>) =>
  model.sidebarLayout === "Rail"
    ? iconButton(
        {
          label: i18n._(copy.expand),
          icon: "sidebar",
          onClick: Message.ClickedExpandSidebar(),
          isDisabled: false,
          variant: "Ghost",
        },
        h,
      )
    : iconButton(
        {
          label: i18n._(copy.collapse),
          icon: "sidebar",
          onClick: Message.ClickedCollapseSidebar(),
          isDisabled: false,
          variant: "Ghost",
        },
        h,
      );

/** The sidebar: the wordmark, Home and Pages, New agent, then the other Agents. */
export const sidebarView = (
  model: Model,
  i18n: I18n,
  h: HtmlBuilder<Message>,
): ReadonlyArray<Html> => [
  brand(
    {
      name: i18n._(copy.wordmark),
      homeHref: homeRouter({ locale: routeLocale(model.route) }),
      layout: model.sidebarLayout,
      wideAction: layoutToggle(model, i18n, h),
      narrowAction: iconButton(
        {
          label: i18n._(copy.hide),
          icon: "close",
          onClick: Message.ClickedDismissSidebar(),
          isDisabled: false,
          variant: "Ghost",
        },
        h,
      ),
    },
    h,
  ),
  workspaceNav(model, i18n, h),
  sidebarButton(
    {
      label: i18n._(copy.newAgent),
      icon: "plus",
      onClick: Message.ClickedNewAgent(),
      layout: model.sidebarLayout,
    },
    h,
  ),
  agentsView(model, i18n, h),
];
