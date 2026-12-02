import type { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import type { I18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import * as stylex from "@stylexjs/stylex";
import { Option } from "effect";
import type { Html, HtmlBuilder } from "foldkit/html";
import { agentRouter, AppRoute, homeRouter, routeLocale } from "./route.ts";
import { problemCopy } from "./runtime/api-problem.ts";
import { agentCrowGround } from "./features/agents/agent-crow.ts";
import { brand } from "./ui/brand.ts";
import { button, iconButton } from "./ui/button.ts";
import { className } from "./ui/class-name.ts";
import { crow } from "./ui/crow.ts";
import { navList } from "./ui/nav-list.ts";
import { skeleton } from "./ui/skeleton.ts";
import { color, font, space } from "./ui/tokens.stylex.ts";
import { Message } from "./message.ts";
import type { Model } from "./model.ts";
import { AgentList } from "./model.ts";

const copy = {
  wordmark: msg`Caw`,
  hide: msg`Hide agents`,
  newAgent: msg`New agent`,
  agents: msg`Agents`,
  loading: msg`Loading agents`,
  none: msg`No agents yet.`,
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
});

const currentAgentId = (model: Model) =>
  AppRoute.match(model.route, {
    Home: () => Option.none<AgentId>(),
    Agent: ({ agentId }) => Option.some(agentId),
    NotFound: () => Option.none<AgentId>(),
  });

const agentsView = (model: Model, i18n: I18n, h: HtmlBuilder<Message>): Html =>
  AgentList.match(model.agentList, {
    Loading: () => skeleton({ label: i18n._(copy.loading), rows: 3 }, h),
    Failed: ({ problem }) =>
      h.div(
        [h.Class(className(styles.status))],
        [
          h.p([], [i18n._(problemCopy[problem])]),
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
      ),
    Loaded: ({ agents }) =>
      agents.length === 0
        ? h.p([h.Class(className(styles.status))], [i18n._(copy.none)])
        : navList(
            {
              heading: i18n._(copy.agents),
              items: agents.map((agent) => ({
                id: agent.id,
                label: agent.name,
                href: agentRouter({ locale: routeLocale(model.route), agentId: agent.id }),
                isCurrent: Option.exists(currentAgentId(model), (agentId) => agentId === agent.id),
                leading: crow(
                  { ground: agentCrowGround(agents, agent.id), size: "Small", isCalling: false },
                  h,
                ),
              })),
            },
            h,
          ),
  });

/** The sidebar: the wordmark, the New agent button and the Agent list. */
export const sidebarView = (
  model: Model,
  i18n: I18n,
  h: HtmlBuilder<Message>,
): ReadonlyArray<Html> => [
  brand(
    {
      name: i18n._(copy.wordmark),
      homeHref: homeRouter({ locale: routeLocale(model.route) }),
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
  button(
    {
      label: i18n._(copy.newAgent),
      variant: "Secondary",
      onClick: Message.ClickedNewAgent(),
      isDisabled: false,
      maybeIcon: Option.some("plus"),
      isWide: true,
    },
    h,
  ),
  agentsView(model, i18n, h),
];
