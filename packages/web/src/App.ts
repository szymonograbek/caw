import { AgentSummary } from "@caw/plugin-web/web-agent";
import { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import type { I18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { Array, Layer, Option } from "effect";
import { Component, Head, Router } from "effect/ui";
import { HtmlHead } from "effect/ui/html";
import { AppFrame } from "#components/AppFrame";
import { loadedValue, loadStateOf } from "#domain/loadState";
import { GetMainAgent } from "#queries/GetMainAgent";
import { ListAgents } from "#queries/ListAgents";
import { ListPages } from "#queries/ListPages";
import { RefreshWorkspaceData } from "#queries/workspaceChanges";
import { ReloadAgents, ShowCreatedPage, StartDraft } from "./appCommands.ts";
import { openAgentIdOf, sheetAgentOf, suggestionOn, takesSheet } from "./appChatSheet.ts";
import { crewUpdates } from "./appCrewUpdates.ts";
import { AppDef } from "./appDef.ts";
import { isUnkeyedDraft, openedDraft, pageKey, startDraft } from "./appDrafts.ts";
import { AppMessage, ChatSheetState, DialogState, WorkspaceFeedState } from "./appModel.ts";
import { navigationUpdates } from "./appNavigationUpdates.ts";
import { workspaceFeed, workspaceFeedUpdates } from "./appWorkspaceFeed.ts";
import { CrewBar } from "./features/agents/components/CrewBar.ts";
import { NewAgentDialog } from "./features/agents/components/NewAgentDialog.ts";
import type { Section } from "./features/agents/components/CrewBar.ts";
import { agentCrowGround } from "./features/agents/domain/agentCrow.ts";
import { Chat } from "./features/chat/components/Chat.ts";
import { ChatPlacement } from "./features/chat/components/chatModel.ts";
import { OpenedPage } from "./features/pages/domain/editorPage.ts";
import { i18nFor } from "./i18n/i18n.ts";
import { translateWith } from "./i18n/translate.ts";
import { AgentPage } from "./pages/agents/AgentPage.ts";
import { HomePage } from "./pages/HomePage.ts";
import { NotFoundPage } from "./pages/NotFoundPage.ts";
import { PagePage } from "./pages/pages/PagePage.ts";
import { PagesPage } from "./pages/pages/PagesPage.ts";
import { AppRoute } from "./routes.ts";
import { CawApi } from "./services/CawApi.ts";

const copy = {
  appName: msg`Caw`,
  agentFallback: msg`Agent`,
  chatWith: msg({ message: "Chat with {name}" }),
};

const sectionOf = (route: AppRoute): Section =>
  AppRoute.match(route, {
    Home: (): Section => "Home",
    Pages: (): Section => "Pages",
    NewPage: (): Section => "Pages",
    Page: (): Section => "Pages",
    Agent: (): Section => "None",
    NotFound: (): Section => "None",
  });

const agentOf = (known: ReadonlyArray<AgentSummary>, agentId: AgentId) =>
  Array.findFirst(known, (agent) => agent.id === agentId);

const agentName = (known: ReadonlyArray<AgentSummary>, agentId: AgentId, i18n: I18n): string =>
  agentOf(known, agentId).pipe(
    Option.map((agent) => agent.name),
    Option.getOrElse(() => i18n._(copy.agentFallback)),
  );

export const AppNoDeps = AppDef.make({
  init: ($) => {
    const step = $.set({
      route: $.props.route,
      chatSheet: ChatSheetState.Closed(),
      dialog: DialogState.Closed(),
      workspaceFeed: WorkspaceFeedState.Connecting(),
      maybeSuggestion: Option.none(),
      maybeCreatedDraft: Option.none(),
      maybeStartedDraft: Option.none(),
    });

    return isUnkeyedDraft($.props.route) ? step.run(startDraft) : step;
  },
  update: { ...navigationUpdates, ...crewUpdates, ...workspaceFeedUpdates },
  subscriptions: ({ model }) => [
    Router.subscription(AppRoute, model.route, (route) => AppMessage.ChangedRoute({ route })),
    workspaceFeed,
  ],
  head: ({ props }) => {
    const appName = i18nFor(props.locale)._(copy.appName);

    return [
      Head.title(appName),
      Head.titleTemplate((title) => `${title} · ${appName}`),
      HtmlHead.lang(props.locale),
    ];
  },
  view: (h, model) => {
    const locale = h.props.locale;
    const i18n = i18nFor(locale);
    const agents = loadStateOf(h.queries.agents);
    const mainAgent = loadStateOf(h.queries.mainAgent);
    const maybeMainAgent = loadedValue(mainAgent);

    const listed = Option.getOrElse(loadedValue(agents), () => []);
    const known = [...Option.toArray(maybeMainAgent), ...listed];

    const chatWith = (agentId: AgentId) => ({
      locale,
      agentId,
      agentName: agentName(known, agentId, i18n),
      maybeDescription: Option.flatMap(agentOf(known, agentId), (agent) => agent.description),
      ground: agentCrowGround(agentId),
    });

    const mainAgentName = Option.match(maybeMainAgent, {
      onNone: () => i18n._(copy.appName),
      onSome: (agent) => agent.name,
    });

    const key = pageKey(model.route, model.maybeCreatedDraft);

    const main = AppRoute.match(model.route, {
      Home: () =>
        HomePage(h, {
          key,
          props: { locale, mainAgentName },
          onEmit: { ChoseSuggestion: ({ text }) => AppMessage.ChoseSuggestion({ text }) },
        }),
      Pages: () => PagesPage(h, { key, props: { locale, mainAgentName } }),
      // An address without a key shows nothing until the app has written one in, at once.
      NewPage: ({ search }) =>
        Option.match(Option.fromUndefinedOr(search.draft), {
          onNone: () => null,
          onSome: (draftKey) =>
            PagePage(h, {
              key,
              props: {
                locale,
                opened: openedDraft(
                  draftKey,
                  Option.fromUndefinedOr(search.parent),
                  model.maybeStartedDraft,
                ),
                mainAgentName,
              },
              onEmit: { CreatedPage: (created) => AppMessage.CreatedPage(created) },
            }),
        }),
      Page: ({ params }) =>
        PagePage(h, {
          key,
          props: { locale, opened: OpenedPage.Existing({ pageId: params.pageId }), mainAgentName },
        }),
      Agent: ({ params }) =>
        AgentPage(h, {
          key: "agent",
          props: {
            ...chatWith(params.agentId),
            initialDraft: Option.filter(model.maybeSuggestion, (shown) =>
              suggestionOn(model.route, shown),
            ).pipe(
              Option.map(({ text }) => text),
              Option.getOrElse(() => ""),
            ),
          },
        }),
      NotFound: () => NotFoundPage(h, { key, props: { locale } }),
    });

    const maybeSheet = takesSheet(model.route)
      ? Option.map(sheetAgentOf(model.chatSheet), (agentId) => ({
          label: translateWith(i18n, copy.chatWith, { name: agentName(known, agentId, i18n) }),
          content: Chat(h, {
            key: "chat",
            props: {
              ...chatWith(agentId),
              placement: ChatPlacement.Sheet({
                fullHref: AppRoute.Agent.href({ params: { agentId } }),
              }),
              initialDraft: "",
            },
            onEmit: { RequestedClose: () => AppMessage.RequestedCloseChat() },
          }),
        }))
      : Option.none();

    const dialog = DialogState.match(model.dialog, {
      Closed: () => null,
      NewAgent: () =>
        NewAgentDialog(h, {
          key: "new-agent",
          props: { locale },
          onEmit: {
            CreatedAgent: ({ agent }) => AppMessage.CreatedAgent({ agent }),
            RequestedClose: () => AppMessage.RequestedCloseDialog(),
          },
        }),
    });

    const frame = AppFrame(h, {
      nav: CrewBar(h, {
        i18n,
        locale,
        section: sectionOf(model.route),
        maybeOpenAgentId: openAgentIdOf(model.route, model.chatSheet),
        onChoseAgent: (agentId) => AppMessage.ClickedCrewMate({ agentId }),
        onChoseNewAgent: AppMessage.ClickedNewAgent(),
        onRetry: AppMessage.ClickedRetryAgents(),
      }),
      main,
      maybeSheet,
    });

    return h.div.children(frame, dialog);
  },
});

export const App = AppNoDeps.pipe(
  Component.provide(
    Layer.mergeAll(
      ListAgents.layer,
      GetMainAgent.layer,
      ListPages.layer,
      RefreshWorkspaceData.layer,
      ReloadAgents.layer,
      ShowCreatedPage.layer,
      StartDraft.layer,
    ).pipe(Layer.provideMerge(CawApi.layer)),
  ),
);
