import { GetMainAgent } from "#queries/GetMainAgent";
import { ListAgents } from "#queries/ListAgents";
import { ListPages } from "#queries/ListPages";
import { RefreshWorkspaceData, WorkspaceChange } from "#queries/workspaceChanges";
import { DraftKey, PageId, WorkspaceEvent } from "@caw/plugin-web/page";
import { AgentSummary } from "@caw/plugin-web/web-agent";
import { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import type { I18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { Array, Effect, Layer, Option, Random, Schedule, Schema, Stream } from "effect";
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
import { OpenedPage } from "./features/pages/domain/editorPage.ts";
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

/**
 * Gives the Page a draft became the draft's place in history, so Back and Forward reach the
 * Page and never an empty draft, then carries on with the navigation that waited for it.
 */
export class ShowCreatedPage extends Command.Service<ShowCreatedPage>()("pages/ShowCreatedPage", {
  args: { pageId: PageId, maybeLeaving: Schema.Option(Router.Attempt) },
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      Router.Router,
      (router) =>
        ({ pageId, maybeLeaving }) =>
          Effect.gen(function* () {
            yield* router.replace(AppRoute.Page({ params: { pageId } }));

            if (Option.isSome(maybeLeaving)) {
              yield* router.retry(maybeLeaving.value);
            }
          }),
    ),
  );
}

/** The characters of a draft's key: lowercase letters and digits. */
const draftKeyDigits = 16;

/** Makes up the key of a draft the person just started, from Effect's `Random`. */
export class StartDraft extends Command.Service<StartDraft>()("pages/StartDraft", {
  success: DraftKey,
}) {
  static readonly layer = this.toLayer(() =>
    Effect.map(
      Effect.replicateEffect(Random.nextIntBetween(0, 36, { halfOpen: true }), draftKeyDigits),
      (digits) => DraftKey.make(digits.map((digit) => digit.toString(36)).join("")),
    ),
  );
}

export const ChatSheetState = UiSchema.TaggedEnum({
  Closed: {},
  Open: { agentId: AgentId },
});

export type ChatSheetState = typeof ChatSheetState.Type;

export const DialogState = UiSchema.TaggedEnum({
  Closed: {},
  NewAgent: {},
});

export const WorkspaceFeedState = UiSchema.TaggedEnum({
  Connecting: {},
  Live: {},
  Lost: {},
});

const Suggestion = Schema.Struct({ agentId: AgentId, text: Schema.String });

/**
 * A draft that became the Page `pageId` while the person stayed on it, and the key its page
 * was mounted under. The Page's route keeps that key, so the editor stays open across the
 * address change instead of remounting.
 */
const CreatedDraft = Schema.Struct({ pageId: PageId, key: Schema.String });

type CreatedDraft = typeof CreatedDraft.Type;

export const AppMessage = UiSchema.TaggedEnum({
  ChangedRoute: { route: AppRoute },
  RequestedCloseChat: {},
  ClickedCrewMate: { agentId: AgentId },
  ClickedNewAgent: {},
  ClickedRetryAgents: {},
  ConnectedWorkspaceFeed: {},
  LostWorkspaceFeed: {},
  ReceivedWorkspaceEvent: { event: WorkspaceEvent },
  StartedDraft: { draftKey: DraftKey },
  CreatedPage: { pageId: PageId, maybeLeaving: Schema.Option(Router.Attempt) },
  RequestedCloseDialog: {},
  CreatedAgent: { agent: AgentSummary },
  ChoseSuggestion: { text: Schema.String },
});

const takesSheet = (route: AppRoute): boolean =>
  AppRoute.match(route, {
    Home: () => false,
    Pages: () => true,
    NewPage: () => true,
    Page: () => true,
    Agent: () => false,
    NotFound: () => true,
  });

const sectionOf = (route: AppRoute): Section =>
  AppRoute.match(route, {
    Home: (): Section => "Home",
    Pages: (): Section => "Pages",
    NewPage: (): Section => "Pages",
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
    NewPage: () => sheetAgentOf(chatSheet),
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

/**
 * What the route's page is mounted under. A new path mounts a fresh page; a draft is keyed by
 * its whole address, since its parent is in the search. The Page a draft became keeps the
 * draft's key.
 */
const pageKey = (route: AppRoute, maybeCreated: Option.Option<CreatedDraft>): string =>
  AppRoute.match(route, {
    Home: () => AppRoute.printPath(route),
    Pages: () => AppRoute.printPath(route),
    NewPage: () => AppRoute.print(route),
    Page: ({ params }) =>
      Option.match(
        Option.filter(maybeCreated, (created) => created.pageId === params.pageId),
        { onNone: () => AppRoute.printPath(route), onSome: (created) => created.key },
      ),
    Agent: () => AppRoute.printPath(route),
    NotFound: () => AppRoute.printPath(route),
  });

/** A draft's address without its key yet, as links write it: the app makes one up. */
const isUnkeyedDraft = (route: AppRoute): boolean =>
  AppRoute.guards.NewPage(route) && route.search.draft === undefined;

const startDraft = StartDraft.make().pipe(
  Command.map((draftKey) => AppMessage.StartedDraft({ draftKey })),
);

/**
 * How the editor opens the draft at `draftKey`: as one the person just started here, or as an
 * address opened again, whose draft may have become a Page since.
 */
const openedDraft = (
  draftKey: DraftKey,
  maybeParentId: Option.Option<PageId>,
  maybeStarted: Option.Option<DraftKey>,
): OpenedPage =>
  Option.contains(maybeStarted, draftKey)
    ? OpenedPage.New({ draftKey, maybeParentId })
    : OpenedPage.Reopened({ draftKey, maybeParentId });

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
    maybeCreatedDraft: Schema.Option(CreatedDraft),
    /** The key of the draft the person just started here, while its address is shown. */
    maybeStartedDraft: Schema.Option(DraftKey),
  }),
  message: AppMessage,
  queries: {
    agents: { query: ListAgents, args: () => ({}) },
    mainAgent: { query: GetMainAgent, args: () => ({}) },
    pages: { query: ListPages, args: () => ({}) },
  },
}).make({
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
  update: ($, message) =>
    AppMessage.match(message, {
      ChangedRoute: ({ route }) => {
        const next = $.evolve({
          route: () => route,
          chatSheet: (chatSheet) => (takesSheet(route) ? chatSheet : ChatSheetState.Closed()),
          maybeSuggestion: (maybe) => Option.filter(maybe, (shown) => suggestionOn(route, shown)),
          maybeCreatedDraft: (maybe) =>
            Option.filter(
              maybe,
              (created) => AppRoute.guards.Page(route) && route.params.pageId === created.pageId,
            ),
          maybeStartedDraft: (maybe) =>
            Option.filter(
              maybe,
              (started) => AppRoute.guards.NewPage(route) && route.search.draft === started,
            ),
        });

        return isUnkeyedDraft(route) ? next.run(startDraft) : next;
      },
      // The key goes into the address in place of the one without it, so Back skips that.
      StartedDraft: ({ draftKey }) => {
        const route = $.model.route;

        if (!AppRoute.guards.NewPage(route) || route.search.draft !== undefined) {
          return $.model;
        }

        return $.evolve({ maybeStartedDraft: () => Option.some(draftKey) }).run(
          Router.patchSearch(AppRoute, route, { draft: draftKey }).pipe(Command.asNoop),
        );
      },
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
      CreatedPage: ({ pageId, maybeLeaving }) =>
        $.evolve({
          maybeCreatedDraft: () =>
            Option.some({ pageId, key: pageKey($.model.route, $.model.maybeCreatedDraft) }),
        }).run(ShowCreatedPage.make({ pageId, maybeLeaving })),
      RequestedCloseDialog: () => $.evolve({ dialog: DialogState.Closed() }),
      CreatedAgent: ({ agent }) =>
        $.evolve({ dialog: DialogState.Closed() }).run(
          AppNavigation.Agent.push({ params: { agentId: agent.id } }).pipe(Command.asNoop),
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
