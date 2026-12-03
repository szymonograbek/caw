import type { I18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { Option } from "effect";
import type { Html, HtmlBuilder } from "foldkit/html";
import { crewOf } from "./features/agents/crew.ts";
import { entriesOf } from "./features/pages/list/model.ts";
import { translateWith } from "./i18n/translate.ts";
import { AppRoute, homeRouter, pagesRouter, routeLocale } from "./route.ts";
import { problemCopy } from "./runtime/api-problem.ts";
import { iconButton } from "./ui/button.ts";
import { crew } from "./ui/crew.ts";
import { topNav } from "./ui/top-nav.ts";
import { Message } from "./message.ts";
import type { Model } from "./model.ts";
import { agentsOf, AgentList, MainAgent, mainAgentOf, sheetAgentOf } from "./model.ts";

const copy = {
  wordmark: msg`Caw`,
  navigation: msg`Workspace`,
  home: msg`Home`,
  pages: msg`Pages`,
  crew: msg`Your agents`,
  newAgent: msg`New agent`,
  retry: msg({ message: "Your agents did not load. {reason} Try again" }),
  working: msg({ message: "{name}, working on {page}" }),
};

type Section = "Home" | "Pages" | "None";

/** Which link the route sits under. */
const currentSection = (model: Model): Section =>
  AppRoute.match(model.route, {
    Home: (): Section => "Home",
    Pages: (): Section => "Pages",
    Page: (): Section => "Pages",
    Agent: (): Section => "None",
    NotFound: (): Section => "None",
  });

/** The Agent whose chat is on screen: the route's own, or the sheet's. */
const openAgentId = (model: Model) =>
  AppRoute.match(model.route, {
    Home: () => sheetAgentOf(model),
    Pages: () => sheetAgentOf(model),
    Page: () => sheetAgentOf(model),
    Agent: ({ agentId }) => Option.some(agentId),
    NotFound: () => sheetAgentOf(model),
  });

const crewView = (model: Model, i18n: I18n, h: HtmlBuilder<Message>): Html => {
  const newAgent = iconButton(
    {
      label: i18n._(copy.newAgent),
      icon: "plus",
      onClick: Message.ClickedNewAgent(),
      isDisabled: false,
      variant: "Ghost",
    },
    h,
  );

  const retry = (reason: string) =>
    iconButton(
      {
        label: translateWith(i18n, copy.retry, { reason }),
        icon: "retry",
        onClick: Message.ClickedRetryAgents(),
        isDisabled: false,
        variant: "Ghost",
      },
      h,
    );

  const failure = AgentList.match(model.agentList, {
    Loading: () =>
      MainAgent.match(model.mainAgent, {
        Loading: () => Option.none<string>(),
        Failed: ({ problem }) => Option.some(i18n._(problemCopy[problem])),
        Loaded: () => Option.none<string>(),
      }),
    Failed: ({ problem }) => Option.some(i18n._(problemCopy[problem])),
    Loaded: () => Option.none<string>(),
  });

  // The crew waits for the Main Agent, so it never shows a moment late at the front.
  const members = MainAgent.guards.Loading(model.mainAgent)
    ? []
    : crewOf(agentsOf(model), mainAgentOf(model), entriesOf(model.pageList));

  return crew(
    {
      label: i18n._(copy.crew),
      mates: members.map((member) => {
        const label = Option.match(member.maybeWorkingOn, {
          onNone: () => member.agent.name,
          onSome: (page) => translateWith(i18n, copy.working, { name: member.agent.name, page }),
        });

        return {
          id: member.agent.id,
          ground: member.ground,
          label,
          tooltip: [label, ...Option.toArray(member.agent.description)].join("\n"),
          isWorking: Option.isSome(member.maybeWorkingOn),
          isOpen: Option.contains(openAgentId(model), member.agent.id),
          onClick: Message.ClickedCrewMate({ agentId: member.agent.id }),
        };
      }),
      end: [...Option.toArray(Option.map(failure, retry)), newAgent],
    },
    h,
  );
};

/** The bar across every page: Caw home, Pages, then the crew and New agent. */
export const crewBarView = (model: Model, i18n: I18n, h: HtmlBuilder<Message>): Html => {
  const locale = routeLocale(model.route);
  const section = currentSection(model);

  return topNav(
    {
      label: i18n._(copy.navigation),
      name: i18n._(copy.wordmark),
      homeHref: homeRouter({ locale }),
      links: [
        {
          id: "home",
          label: i18n._(copy.home),
          href: homeRouter({ locale }),
          isCurrent: section === "Home",
          isWideOnly: true,
        },
        {
          id: "pages",
          label: i18n._(copy.pages),
          href: pagesRouter({ locale }),
          isCurrent: section === "Pages",
          isWideOnly: false,
        },
      ],
      end: [crewView(model, i18n, h)],
    },
    h,
  );
};
