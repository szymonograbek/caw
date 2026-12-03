import type { PageEntry } from "@caw/plugin-web/page";
import type { AgentSummary } from "@caw/plugin-web/web-agent";
import type { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import type { I18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { Option } from "effect";
import type { Html } from "effect/ui/html";
import { IconButton } from "#components/Button";
import { Crew } from "#components/Crew";
import { TopNav } from "#components/TopNav";
import { problemCopy } from "#domain/apiProblem";
import { LoadState, loadedValue } from "#domain/loadState";
import { translateWith } from "../../../i18n/translate.ts";
import { AppRoute } from "../../../routes.ts";
import { crewOf } from "../domain/crew.ts";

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

export type Section = "Home" | "Pages" | "None";

export interface CrewBarOptions<M> {
  readonly i18n: I18n;
  readonly section: Section;
  readonly agents: LoadState<ReadonlyArray<AgentSummary>>;
  readonly mainAgent: LoadState<AgentSummary>;
  readonly entries: ReadonlyArray<PageEntry>;
  readonly maybeOpenAgentId: Option.Option<AgentId>;
  readonly onCrewMate: (agentId: AgentId) => M;
  readonly onNewAgent: M;
  readonly onRetry: M;
}

const failureOf = <M>(options: CrewBarOptions<M>): Option.Option<string> => {
  const { i18n } = options;

  return LoadState.$match(options.agents, {
    Loading: () =>
      LoadState.$match(options.mainAgent, {
        Loading: () => Option.none<string>(),
        Failed: ({ problem }) => Option.some(i18n._(problemCopy[problem])),
        Loaded: () => Option.none<string>(),
      }),
    Failed: ({ problem }) => Option.some(i18n._(problemCopy[problem])),
    Loaded: () => Option.none<string>(),
  });
};

const CrewView = <M>(h: Html.H<M>, options: CrewBarOptions<M>) => {
  const { i18n } = options;

  const newAgent = IconButton(h, {
    label: i18n._(copy.newAgent),
    icon: "plus",
    onPress: options.onNewAgent,
    isDisabled: false,
    variant: "Ghost",
  });

  const retry = (reason: string) =>
    IconButton(h, {
      label: translateWith(i18n, copy.retry, { reason }),
      icon: "retry",
      onPress: options.onRetry,
      isDisabled: false,
      variant: "Ghost",
    });

  const members = LoadState.$is("Loading")(options.mainAgent)
    ? []
    : crewOf(
        Option.getOrElse(loadedValue(options.agents), () => []),
        loadedValue(options.mainAgent),
        options.entries,
      );

  return Crew(h, {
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
        isOpen: Option.contains(options.maybeOpenAgentId, member.agent.id),
        onPress: options.onCrewMate(member.agent.id),
      };
    }),
    end: [...Option.toArray(Option.map(failureOf(options), retry)), newAgent],
  });
};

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
    end: [CrewView(h, options)],
  });
};
