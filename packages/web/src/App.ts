import { GetMainAgent } from "#queries/GetMainAgent";
import { ListAgents } from "#queries/ListAgents";
import { ListPages } from "#queries/ListPages";
import { RefreshWorkspaceData, WorkspaceChange } from "#queries/workspaceChanges";
import { Page, PageId, WorkspaceEvent } from "@caw/plugin-web/page";
import { AgentSummary } from "@caw/plugin-web/web-agent";
import { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import type { I18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { Array, Effect, Layer, Option, Schedule, Schema, Stream } from "effect";
import { Command, Component, Head, Router, Subscription, UiSchema } from "effect/ui";
import { Html, HtmlHead } from "effect/ui/html";
import { AppFrame } from "#components/AppFrame";
import { loadedValue, loadStateOf } from "#domain/loadState";
import { CrewBar } from "./features/agents/components/CrewBar.ts";
import { NewAgentDialog } from "./features/agents/components/NewAgentDialog.ts";
import type { Section } from "./features/agents/components/CrewBar.ts";
import { agentCrowGround } from "./features/agents/domain/agentCrow.ts";
import { Chat } from "./features/chat/components/Chat.ts";
import { ChatPlacement } from "./features/chat/components/chatModel.ts";
import { NewPageDialog } from "./features/pages/components/NewPageDialog.ts";
import { i18nFor } from "./i18n/i18n.ts";
import { LocaleSchema } from "./i18n/localePrefix.ts";
import { translateWith } from "./i18n/translate.ts";
import { AgentPage } from "./pages/agents/AgentPage.ts";
import { HomePage } from "./pages/HomePage.ts";
import { NotFoundPage } from "./pages/NotFoundPage.ts";
import { PagePage } from "./pages/pages/PagePage.ts";
import { PagesPage } from "./pages/pages/PagesPage.ts";
import { AppRoute } from "./routes.ts";
import { CawApi, WorkspaceFeed } from "./services/CawApi.ts";

const copy = {
  appName: msg`Caw`,
  agentFallback: msg`Agent`,
  chatWith: msg({ message: "Chat with {name}" }),
};

const AppNavigation = Router.navigable(AppRoute);

export class ReloadAgents extends Command.Service<ReloadAgents>()("agents/ReloadAgents", {
  invalidates: () => [ListAgents, GetMainAgent],
}) {
  static readonly layer = this.toLayer(() => Effect.void);
}

export const ChatSheetState = UiSchema.TaggedEnum({
  Closed: {},
  Open: { agentId: AgentId },
});

export type ChatSheetState = typeof ChatSheetState.Type;

export const DialogState = UiSchema.TaggedEnum({
  Closed: {},
  NewAgent: {},
  NewPage: { maybeParentId: Schema.Option(PageId) },
});

export const WorkspaceFeedState = UiSchema.TaggedEnum({
  Connecting: {},
  Live: {},
  Lost: {},
});

const Suggestion = Schema.Struct({ agentId: AgentId, text: Schema.String });

export const AppMessage = UiSchema.TaggedEnum({
  ChangedRoute: { route: AppRoute },
  RequestedCloseChat: {},
  ClickedCrewMate: { agentId: AgentId },
  ClickedNewAgent: {},
  ClickedRetryAgents: {},
  ConnectedWorkspaceFeed: {},
  LostWorkspaceFeed: {},
  ReceivedWorkspaceEvent: { event: WorkspaceEvent },
  RequestedNewPage: {},
  RequestedSubpage: { parentId: PageId },
  RequestedCloseDialog: {},
  CreatedAgent: { agent: AgentSummary },
  CreatedPage: { page: Page },
  ChoseSuggestion: { text: Schema.String },
});

const takesSheet = (route: AppRoute): boolean =>
  AppRoute.match(route, {
    Home: () => false,
    Pages: () => true,
    Page: () => true,
    Agent: () => false,
    NotFound: () => true,
  });

const sectionOf = (route: AppRoute): Section =>
  AppRoute.match(route, {
    Home: (): Section => "Home",
    Pages: (): Section => "Pages",
    Page: (): Section => "Pages",
    Agent: (): Section => "None",
    NotFound: (): Section => "None",
  });

const sheetAgentOf = (chatSheet: ChatSheetState): Option.Option<AgentId> =>
  ChatSheetState.match(chatSheet, {
    Closed: () => Option.none(),
    Open: ({ agentId }) => Option.some(agentId),
  });

const openAgentIdOf = (route: AppRoute, chatSheet: ChatSheetState): Option.Option<AgentId> =>
  AppRoute.match(route, {
    Home: () => sheetAgentOf(chatSheet),
    Pages: () => sheetAgentOf(chatSheet),
    Page: () => sheetAgentOf(chatSheet),
    Agent: ({ params }) => Option.some(params.agentId),
    NotFound: () => sheetAgentOf(chatSheet),
  });

const toggledSheet = (chatSheet: ChatSheetState, agentId: AgentId): ChatSheetState =>
  Option.contains(sheetAgentOf(chatSheet), agentId)
    ? ChatSheetState.Closed()
    : ChatSheetState.Open({ agentId });

const agentOf = (known: ReadonlyArray<AgentSummary>, agentId: AgentId) =>
  Array.findFirst(known, (agent) => agent.id === agentId);

const agentName = (known: ReadonlyArray<AgentSummary>, agentId: AgentId, i18n: I18n): string =>
  agentOf(known, agentId).pipe(
    Option.map((agent) => agent.name),
    Option.getOrElse(() => i18n._(copy.agentFallback)),
  );

const suggestionOn = (route: AppRoute, suggestion: typeof Suggestion.Type) =>
  AppRoute.guards.Agent(route) && route.params.agentId === suggestion.agentId;

const workspaceFeed = Subscription.make(
  "workspaceFeed",
  Stream.unwrap(
    Effect.gen(function* () {
      const api = yield* CawApi;

      return api.workspaceFeed.pipe(
        Stream.map((feed) =>
          WorkspaceFeed.$match(feed, {
            Opened: () => AppMessage.ConnectedWorkspaceFeed(),
            Received: ({ event }) => AppMessage.ReceivedWorkspaceEvent({ event }),
          }),
        ),
        Stream.concat(Stream.make(AppMessage.LostWorkspaceFeed())),
        Stream.catchTag("ApiError", () => Stream.make(AppMessage.LostWorkspaceFeed())),
        Stream.repeat(Schedule.spaced("2 seconds")),
      );
    }),
  ),
);

export const AppNoDeps = Html.component({
  name: "App",
  props: Schema.Struct({ route: AppRoute, locale: LocaleSchema }),
  model: Schema.Struct({
    route: AppRoute,
    chatSheet: ChatSheetState,
    dialog: DialogState,
    workspaceFeed: WorkspaceFeedState,
    maybeSuggestion: Schema.Option(Suggestion),
  }),
  message: AppMessage,
  queries: {
    agents: { query: ListAgents, args: () => ({}) },
    mainAgent: { query: GetMainAgent, args: () => ({}) },
    pages: { query: ListPages, args: () => ({}) },
  },
}).make({
  init: ($) => ({
    route: $.props.route,
    chatSheet: ChatSheetState.Closed(),
    dialog: DialogState.Closed(),
    workspaceFeed: WorkspaceFeedState.Connecting(),
    maybeSuggestion: Option.none(),
  }),
  update: ($, message) =>
    AppMessage.match(message, {
      ChangedRoute: ({ route }) =>
        $.evolve({
          route: () => route,
          chatSheet: (chatSheet) => (takesSheet(route) ? chatSheet : ChatSheetState.Closed()),
          maybeSuggestion: (maybe) => Option.filter(maybe, (shown) => suggestionOn(route, shown)),
        }),
      RequestedCloseChat: () => $.evolve({ chatSheet: () => ChatSheetState.Closed() }),
      ClickedCrewMate: ({ agentId }) =>
        takesSheet($.model.route)
          ? $.evolve({ chatSheet: (chatSheet) => toggledSheet(chatSheet, agentId) })
          : $.run(AppNavigation.Agent.push({ params: { agentId } }).pipe(Command.asNoop)),
      ClickedNewAgent: () => $.evolve({ dialog: DialogState.NewAgent() }),
      ClickedRetryAgents: () => $.run(ReloadAgents.make()),
      ConnectedWorkspaceFeed: () => {
        const wasLost = WorkspaceFeedState.guards.Lost($.model.workspaceFeed);
        const live = $.evolve({ workspaceFeed: () => WorkspaceFeedState.Live() });

        return wasLost
          ? live.run(RefreshWorkspaceData.make({ change: WorkspaceChange.Reconnected() }))
          : live;
      },
      LostWorkspaceFeed: () => $.evolve({ workspaceFeed: () => WorkspaceFeedState.Lost() }),
      ReceivedWorkspaceEvent: ({ event }) =>
        $.run(RefreshWorkspaceData.make({ change: WorkspaceChange.Announced({ event }) })),
      RequestedNewPage: () =>
        $.evolve({ dialog: DialogState.NewPage({ maybeParentId: Option.none() }) }),
      RequestedSubpage: ({ parentId }) =>
        $.evolve({ dialog: DialogState.NewPage({ maybeParentId: Option.some(parentId) }) }),
      RequestedCloseDialog: () => $.evolve({ dialog: DialogState.Closed() }),
      CreatedAgent: ({ agent }) =>
        $.evolve({ dialog: DialogState.Closed() }).run(
          AppNavigation.Agent.push({ params: { agentId: agent.id } }).pipe(Command.asNoop),
        ),
      CreatedPage: ({ page }) =>
        $.evolve({ dialog: DialogState.Closed() }).run(
          AppNavigation.Page.push({ params: { pageId: page.id } }).pipe(Command.asNoop),
        ),
      ChoseSuggestion: ({ text }) =>
        Option.match(loadedValue(loadStateOf($.queries.mainAgent)), {
          onNone: () => $.model,
          onSome: (agent) =>
            $.evolve({
              maybeSuggestion: () => Option.some({ agentId: agent.id, text }),
            }).run(
              AppNavigation.Agent.push({ params: { agentId: agent.id } }).pipe(Command.asNoop),
            ),
        }),
    }),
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
      ground: agentCrowGround(listed, agentId),
    });

    const mainAgentName = Option.match(maybeMainAgent, {
      onNone: () => i18n._(copy.appName),
      onSome: (agent) => agent.name,
    });

    const key = AppRoute.printPath(model.route);

    const main = AppRoute.match(model.route, {
      Home: () =>
        HomePage(h, {
          key,
          props: { locale, mainAgentName },
          onEmit: { ChoseSuggestion: ({ text }) => AppMessage.ChoseSuggestion({ text }) },
        }),
      Pages: () =>
        PagesPage(h, {
          key,
          props: { locale, mainAgentName },
          onEmit: { RequestedNewPage: () => AppMessage.RequestedNewPage() },
        }),
      Page: ({ params }) =>
        PagePage(h, {
          key,
          props: { locale, pageId: params.pageId, mainAgentName },
          onEmit: {
            RequestedSubpage: ({ parentId }) => AppMessage.RequestedSubpage({ parentId }),
          },
        }),
      Agent: ({ params }) =>
        AgentPage(h, {
          key,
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
            key: `chat-${agentId}`,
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
      NewPage: ({ maybeParentId }) =>
        NewPageDialog(h, {
          key: "new-page",
          props: { locale, maybeParentId },
          onEmit: {
            CreatedPage: ({ page }) => AppMessage.CreatedPage({ page }),
            RequestedClose: () => AppMessage.RequestedCloseDialog(),
          },
        }),
    });

    const frame = AppFrame(h, {
      nav: CrewBar(h, {
        i18n,
        section: sectionOf(model.route),
        agents,
        mainAgent,
        entries: Option.getOrElse(loadedValue(loadStateOf(h.queries.pages)), () => []),
        maybeOpenAgentId: openAgentIdOf(model.route, model.chatSheet),
        onCrewMate: (agentId) => AppMessage.ClickedCrewMate({ agentId }),
        onNewAgent: AppMessage.ClickedNewAgent(),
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
    ).pipe(Layer.provideMerge(CawApi.layer)),
  ),
);
