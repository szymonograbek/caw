import type { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import type { I18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { Option } from "effect";
import type { Html } from "effect/ui/html";
import { TopNav } from "#components/TopNav";
import type { Locale } from "../../../i18n/locales.ts";
import { AppRoute } from "../../../routes.ts";
import { AgentMenu } from "./AgentMenu.ts";

const copy = {
  wordmark: msg`Caw`,
  navigation: msg`Workspace`,
  home: msg`Home`,
  pages: msg`Pages`,
};

export type Section = "Home" | "Pages" | "None";

export interface CrewBarOptions<M> {
  readonly i18n: I18n;
  readonly locale: Locale;
  readonly section: Section;
  readonly maybeOpenAgentId: Option.Option<AgentId>;
  readonly onChoseAgent: (agentId: AgentId) => M;
  readonly onChoseNewAgent: M;
  readonly onRetry: M;
}

/** The top bar: the workspace's links on one side, and the menu of Agents to chat with on the other. */
export const CrewBar = <M>(h: Html.H<M>, options: CrewBarOptions<M>) => {
  const { i18n } = options;

  return TopNav(h, {
    label: i18n._(copy.navigation),
    name: i18n._(copy.wordmark),
    homeHref: AppRoute.Home.href(),
    links: [
      {
        id: "home",
        label: i18n._(copy.home),
        href: AppRoute.Home.href(),
        isCurrent: options.section === "Home",
        isWideOnly: true,
      },
      {
        id: "pages",
        label: i18n._(copy.pages),
        href: AppRoute.Pages.href(),
        isCurrent: options.section === "Pages",
        isWideOnly: false,
      },
    ],
    end: [
      AgentMenu(h, {
        key: "agent-menu",
        props: { locale: options.locale, maybeOpenAgentId: options.maybeOpenAgentId },
        onEmit: {
          ChoseAgent: ({ agentId }) => options.onChoseAgent(agentId),
          ChoseNewAgent: () => options.onChoseNewAgent,
          RequestedRetry: () => options.onRetry,
        },
      }),
    ],
  });
};
