import { GetMainAgent } from "#queries/GetMainAgent";
import { ListAgents } from "#queries/ListAgents";
import { ListPages } from "#queries/ListPages";
import type { PageEntry } from "@caw/plugin-web/page";
import type { AgentSummary } from "@caw/plugin-web/web-agent";
import { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import type { I18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { Layer, Option, Schema } from "effect";
import { Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { IconButton } from "#components/Button";
import type { MenuChoice } from "#components/ChoiceMenu";
import { ChoiceMenu } from "#components/ChoiceMenu";
import { TopNavGroup } from "#components/TopNav";
import { WorkLink } from "#components/WorkLink";
import { problemCopy } from "#domain/apiProblem";
import { LoadState, loadedValue, loadStateOf } from "#domain/loadState";
import { i18nFor } from "../../../i18n/i18n.ts";
import { LocaleSchema } from "../../../i18n/localePrefix.ts";
import { translateWith } from "../../../i18n/translate.ts";
import { AppRoute } from "../../../routes.ts";
import { CawApi } from "../../../services/CawApi.ts";
import type { CrewWork } from "../domain/agentMenu.ts";
import {
  AgentMenuChoice,
  agentValue,
  choiceOf,
  crewWorkOf,
  newAgentValue,
  shownMemberOf,
} from "../domain/agentMenu.ts";
import type { CrewMember } from "../domain/crew.ts";
import { AgentWork, crewOf } from "../domain/crew.ts";

const copy = {
  chatWith: msg({ message: "Chat with {name}" }),
  heading: msg`Chat with`,
  newAgent: msg`New agent`,
  retry: msg({ message: "Your agents did not load. {reason} Try again" }),
  moreWork: msg({ message: "+{count}" }),
  moreWorkLabel: msg({
    message:
      "{work}. {count, plural, one {# more agent is working} other {# more agents are working}}",
  }),
};

/** How each kind of work reads: on the Agent's menu row, in the link beside the button, and as that link's full label. */
const workCopy = AgentWork.$match({
  Reading: () => ({
    row: msg({ message: "Reading {page}" }),
    link: msg({ message: "reading {page}" }),
    label: msg({ message: "{name} is reading {page}" }),
  }),
  Working: () => ({
    row: msg({ message: "Working on {page}" }),
    link: msg({ message: "working on {page}" }),
    label: msg({ message: "{name} is working on {page}" }),
  }),
});

export const AgentMenuState = UiSchema.TaggedEnum({
  Closed: {},
  Open: {},
});

export type AgentMenuState = typeof AgentMenuState.Type;

export const AgentMenuMessage = UiSchema.TaggedEnum({
  RequestedOpenAgentMenu: {},
  RequestedCloseAgentMenu: {},
  PickedAgentMenu: { value: Schema.String },
  ClickedRetryAgents: {},
});

export const AgentMenuEvents = UiSchema.TaggedEnum({
  ChoseAgent: { agentId: AgentId },
  ChoseNewAgent: {},
  RequestedRetry: {},
});

const crewFrom = (
  agents: LoadState<ReadonlyArray<AgentSummary>>,
  mainAgent: LoadState<AgentSummary>,
  entries: ReadonlyArray<PageEntry>,
): ReadonlyArray<CrewMember> =>
  LoadState.$is("Loading")(mainAgent)
    ? []
    : crewOf(
        Option.getOrElse(loadedValue(agents), () => []),
        loadedValue(mainAgent),
        entries,
      );

const failureOf = (
  agents: LoadState<ReadonlyArray<AgentSummary>>,
  mainAgent: LoadState<AgentSummary>,
) => {
  if (LoadState.$is("Failed")(agents)) {
    return Option.some(agents.problem);
  }

  if (LoadState.$is("Loading")(agents) && LoadState.$is("Failed")(mainAgent)) {
    return Option.some(mainAgent.problem);
  }

  return Option.none();
};

const choiceFor = (
  member: CrewMember,
  maybeOpenAgentId: Option.Option<AgentId>,
  i18n: I18n,
): MenuChoice => ({
  value: agentValue(member.agent.id),
  title: member.agent.name,
  ground: member.ground,
  maybeDetail: Option.match(member.maybeWork, {
    onSome: (work) =>
      Option.some({
        text: translateWith(i18n, workCopy(work).row, { page: work.page.title }),
        tone: "Live" as const,
      }),
    onNone: () =>
      Option.map(member.agent.description, (text) => ({ text, tone: "Quiet" as const })),
  }),
  isChosen: Option.contains(maybeOpenAgentId, member.agent.id),
});

const workView = <M>(h: Html.H<M>, crewWork: CrewWork, i18n: I18n) => {
  const { member, work, others } = crewWork;

  const wording = workCopy(work);

  const label = translateWith(i18n, wording.label, {
    name: member.agent.name,
    page: work.page.title,
  });

  return WorkLink(h, {
    href: AppRoute.Page.href({ params: { pageId: work.page.id } }),
    label:
      others === 0
        ? label
        : i18n._({ ...copy.moreWorkLabel, values: { work: label, count: others } }),
    text: translateWith(i18n, wording.link, { page: work.page.title }),
    ground: member.ground,
    maybeMore:
      others === 0
        ? Option.none()
        : Option.some(translateWith(i18n, copy.moreWork, { count: i18n.number(others) })),
  });
};

export const AgentMenuNoDeps = Html.component({
  name: "AgentMenu",
  props: Schema.Struct({
    locale: LocaleSchema,
    maybeOpenAgentId: Schema.Option(AgentId),
  }),
  model: Schema.Struct({ menu: AgentMenuState }),
  message: AgentMenuMessage,
  events: AgentMenuEvents,
  queries: {
    agents: { query: ListAgents, args: () => ({}) },
    mainAgent: { query: GetMainAgent, args: () => ({}) },
    pages: { query: ListPages, args: () => ({}) },
  },
}).make({
  init: () => ({ menu: AgentMenuState.Closed() }),
  update: ($, message) =>
    AgentMenuMessage.match(message, {
      RequestedOpenAgentMenu: () => $.evolve({ menu: () => AgentMenuState.Open() }),
      RequestedCloseAgentMenu: () => $.evolve({ menu: () => AgentMenuState.Closed() }),
      PickedAgentMenu: ({ value }) => {
        const crew = crewFrom(loadStateOf($.queries.agents), loadStateOf($.queries.mainAgent), []);
        const closed = $.evolve({ menu: () => AgentMenuState.Closed() });

        return Option.match(choiceOf(value, crew), {
          onNone: () => closed,
          onSome: AgentMenuChoice.$match({
            Agent: ({ agentId }) => closed.emit(AgentMenuEvents.ChoseAgent({ agentId })),
            NewAgent: () => closed.emit(AgentMenuEvents.ChoseNewAgent()),
          }),
        });
      },
      ClickedRetryAgents: () => $.emit(AgentMenuEvents.RequestedRetry()),
    }),
  view: (h, model) => {
    const i18n = i18nFor(h.props.locale);
    const agents = loadStateOf(h.queries.agents);
    const mainAgent = loadStateOf(h.queries.mainAgent);
    const entries = Option.getOrElse(loadedValue(loadStateOf(h.queries.pages)), () => []);
    const crew = crewFrom(agents, mainAgent, entries);
    const { maybeOpenAgentId } = h.props;

    const retry = Option.map(failureOf(agents, mainAgent), (problem) =>
      IconButton(h, {
        label: translateWith(i18n, copy.retry, { reason: i18n._(problemCopy[problem]) }),
        icon: "retry",
        onPress: AgentMenuMessage.ClickedRetryAgents(),
        isDisabled: false,
        variant: "Ghost",
      }),
    );

    const menu = Option.map(shownMemberOf(crew, maybeOpenAgentId), (shown) =>
      ChoiceMenu(h, {
        isOpen: AgentMenuState.guards.Open(model.menu),
        label: translateWith(i18n, copy.chatWith, { name: shown.agent.name }),
        ground: shown.ground,
        heading: i18n._(copy.heading),
        choices: crew.map((member) => choiceFor(member, maybeOpenAgentId, i18n)),
        actions: [{ value: newAgentValue, label: i18n._(copy.newAgent), icon: "plus" }],
        onRequestOpen: AgentMenuMessage.RequestedOpenAgentMenu(),
        onRequestClose: AgentMenuMessage.RequestedCloseAgentMenu(),
        onPick: (value) => AgentMenuMessage.PickedAgentMenu({ value }),
      }),
    );

    return TopNavGroup(h, [
      Option.getOrNull(Option.map(crewWorkOf(crew), (work) => workView(h, work, i18n))),
      Option.getOrNull(retry),
      Option.getOrNull(menu),
    ]);
  },
});

export const AgentMenu = AgentMenuNoDeps.pipe(
  Component.provide(
    Layer.mergeAll(ListAgents.layer, GetMainAgent.layer, ListPages.layer).pipe(
      Layer.provideMerge(CawApi.layer),
    ),
  ),
);
