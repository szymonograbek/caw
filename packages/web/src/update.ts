import type { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { Option } from "effect";
import type { Runtime } from "foldkit";
import { Command, Update } from "foldkit";
import { UrlRequest } from "foldkit/navigation";
import { modifyFields } from "foldkit/struct";
import { toString as urlToString } from "foldkit/url";
import type { AgentSummary } from "./features/agents/domain/agent.ts";
import { Page as ChatPage } from "./features/chat/model.ts";
import * as Chat from "./features/chat/update.ts";
import { OutMessage as ChatOutMessage } from "./features/chat/message.ts";
import type { Message as ChatMessage } from "./features/chat/message.ts";
import * as Dashboard from "./features/dashboard/update.ts";
import * as NewAgent from "./features/new-agent/update.ts";
import { OutMessage as NewAgentOutMessage } from "./features/new-agent/message.ts";
import type { Message as NewAgentMessage } from "./features/new-agent/message.ts";
import * as Editor from "./features/pages/editor/update.ts";
import * as PageListFeature from "./features/pages/list/update.ts";
import * as NewPage from "./features/pages/new-page/update.ts";
import { agentRouter, AppRoute, routeLocale, urlToAppRoute } from "./route.ts";
import type { CawApi } from "./runtime/caw-api.ts";
import { LoadAgents, LoadExternal, LoadMainAgent, PushUrl } from "./command.ts";
import { Message } from "./message.ts";
import type { Model } from "./model.ts";
import { AgentList, MainAgent, mainAgentOf, WorkspaceFeed } from "./model.ts";
import {
  expandSidebar,
  foldDashboard,
  foldEditor,
  foldNewPage,
  foldPageList,
  receivedWorkspaceEvent,
  reloadWorkspace,
  toGotDashboardMessage,
  toGotEditorMessage,
  toGotPageListMessage,
  type Step,
} from "./workspace-update.ts";

type UpdateReturn = Update.Return<Model, Message, CawApi>;

const toGotChatMessage = (message: ChatMessage) => Message.GotChatMessage({ message });

const toGotNewAgentMessage = (message: NewAgentMessage) => Message.GotNewAgentMessage({ message });

const agentHref = (model: Model, agent: AgentSummary) =>
  agentRouter({ locale: routeLocale(model.route), agentId: agent.id });

const openChat =
  (agentId: AgentId): Step =>
  (model) => {
    if (Option.exists(model.maybeChat, (chat) => chat.agentId === agentId)) {
      return { model };
    }

    // A chat still opening has nothing of its own on screen, so the one before it stays.
    const leaving = Option.filter(
      model.maybeChat,
      (chat) => !ChatPage.guards.Opening(chat.page),
    ).pipe(Option.orElse(() => model.maybeLeavingChat));

    return Update.foldChildInit(Chat.init(agentId), {
      toParentModel: (chat) =>
        modifyFields(model, {
          maybeChat: () => Option.some(chat),
          maybeLeavingChat: () => leaving,
        }),
      toParentMessage: toGotChatMessage,
    });
  };

const closeChat: Step = (model) => ({
  model: modifyFields(model, {
    maybeChat: () => Option.none(),
    maybeLeavingChat: () => Option.none(),
  }),
});

/** Once the open chat shows something of its own, the leaving one goes. */
const settleChat: Step = (model) => ({
  model: Option.exists(model.maybeChat, (chat) => ChatPage.guards.Opening(chat.page))
    ? model
    : modifyFields(model, { maybeLeavingChat: () => Option.none() }),
});

/** Home has the Main Agent's chat beside the Dashboard, once Caw has named the Main Agent. */
const openMainChat: Step = (model) =>
  Option.match(mainAgentOf(model), {
    onNone: () => closeChat(model),
    onSome: (agent) => openChat(agent.id)(model),
  });

/** Opens the chat the route shows, keeps it when it is the same, and drops it elsewhere. */
const syncChat: Step = (model) =>
  AppRoute.match(model.route, {
    Home: () => openMainChat(model),
    Pages: () => closeChat(model),
    Page: () => closeChat(model),
    Agent: ({ agentId }) => openChat(agentId)(model),
    NotFound: () => closeChat(model),
  });

/** Leaving a Page sends what the person typed and has not saved yet. */
const leavePage: Step = (model) => ({
  model: modifyFields(model, { maybePage: () => Option.none() }),
  commands: Option.match(model.maybePage, {
    onNone: () => [],
    onSome: (page) => Command.mapMessages(Editor.flush(page), toGotEditorMessage),
  }),
});

/** Opens the route's Page, keeps it when it is the same, and closes it elsewhere. */
const syncPage: Step = (model) =>
  AppRoute.match(model.route, {
    Home: () => leavePage(model),
    Pages: () => leavePage(model),
    Page: ({ pageId }) => {
      if (Option.exists(model.maybePage, (page) => page.pageId === pageId)) {
        return { model };
      }

      return Update.combine(model, [
        leavePage,
        (left) =>
          Update.foldChildInit(Editor.init(pageId), {
            toParentModel: (page) => modifyFields(left, { maybePage: () => Option.some(page) }),
            toParentMessage: toGotEditorMessage,
          }),
      ]);
    },
    Agent: () => leavePage(model),
    NotFound: () => leavePage(model),
  });

const goTo =
  (route: AppRoute): Step =>
  (model) =>
    Update.combine(
      modifyFields(model, { route: () => route, sidebar: () => "Collapsed" as const }),
      [syncChat, syncPage],
    );

export const init: Runtime.RoutingApplicationInit<Model, Message, void, CawApi> = (url) => {
  const route = urlToAppRoute(url);
  const dashboard = Dashboard.init();
  const pageList = PageListFeature.init();

  return Update.combine(
    {
      route,
      agentList: AgentList.Loading(),
      mainAgent: MainAgent.Loading(),
      sidebar: "Collapsed",
      sidebarLayout: "Full",
      workspaceFeed: WorkspaceFeed.Connecting(),
      dashboard: dashboard.model,
      pageList: pageList.model,
      newAgent: NewAgent.init(),
      newPage: NewPage.init(),
      maybeChat: Option.none(),
      maybeLeavingChat: Option.none(),
      maybePage: Option.none(),
    },
    [
      goTo(route),
      (model) => ({
        model,
        commands: [
          LoadAgents(),
          LoadMainAgent(),
          ...Command.mapMessages(dashboard.commands, toGotDashboardMessage),
          ...Command.mapMessages(pageList.commands, toGotPageListMessage),
        ],
      }),
    ],
  );
};

const foldChat = Update.foldChild({
  update: Chat.update,
  read: (model: Model) => model.maybeChat,
  write: (model, chat) => modifyFields(model, { maybeChat: () => Option.some(chat) }),
  toParentMessage: toGotChatMessage,
  foldOutMessage: ChatOutMessage.match<Step>({
    RequestedNavigation: () => expandSidebar,
  }),
});

/** A created Agent joins the list and its chat opens. */
const addAgent =
  (agent: AgentSummary): Step =>
  (model) => ({
    model: modifyFields(model, {
      agentList: (agentList) =>
        AgentList.Loaded({
          agents: AgentList.match(agentList, {
            Loading: () => [agent],
            Failed: () => [agent],
            Loaded: ({ agents }) => [...agents, agent],
          }),
        }),
    }),
    commands: [PushUrl({ url: agentHref(model, agent) })],
  });

const newAgentFold = {
  read: (model: Model) => Option.some(model.newAgent),
  write: (model: Model, newAgent: Model["newAgent"]) =>
    modifyFields(model, { newAgent: () => newAgent }),
  toParentMessage: toGotNewAgentMessage,
};

const foldNewAgent = Update.foldChild({
  update: NewAgent.update,
  ...newAgentFold,
  foldOutMessage: NewAgentOutMessage.match<Step>({
    CreatedAgent: ({ agent }) => addAgent(agent),
  }),
});

const openNewAgent = Update.foldChildStep({ update: NewAgent.open, ...newAgentFold });

/** Loads again whatever failed: the Agent list, and the Main Agent if Caw did not name it. */
const retryAgents: Step = (model) => {
  const agentsStep: UpdateReturn = {
    model: modifyFields(model, { agentList: () => AgentList.Loading() }),
    commands: [LoadAgents()],
  };

  if (!MainAgent.guards.Failed(model.mainAgent)) {
    return agentsStep;
  }

  return {
    model: modifyFields(agentsStep.model, { mainAgent: () => MainAgent.Loading() }),
    commands: [LoadAgents(), LoadMainAgent()],
  };
};

export const update = (model: Model, message: Message): UpdateReturn =>
  Message.match(message, {
    ClickedLink: ({ request }) =>
      UrlRequest.match<UpdateReturn>(request, {
        Internal: ({ url }) => ({ model, commands: [PushUrl({ url: urlToString(url) })] }),
        External: ({ href }) => ({ model, commands: [LoadExternal({ href })] }),
      }),
    ChangedUrl: ({ url }) => goTo(urlToAppRoute(url))(model),
    CompletedNavigate: () => ({ model }),
    CompletedLoadExternal: () => ({ model }),
    SucceededLoadAgents: ({ agents }) => ({
      model: modifyFields(model, { agentList: () => AgentList.Loaded({ agents }) }),
    }),
    FailedLoadAgents: ({ problem }) => ({
      model: modifyFields(model, { agentList: () => AgentList.Failed({ problem }) }),
    }),
    SucceededLoadMainAgent: ({ agent }) =>
      syncChat(modifyFields(model, { mainAgent: () => MainAgent.Loaded({ agent }) })),
    FailedLoadMainAgent: ({ problem }) => ({
      model: modifyFields(model, { mainAgent: () => MainAgent.Failed({ problem }) }),
    }),
    ClickedRetryAgents: () => retryAgents(model),
    ClickedNewAgent: () => openNewAgent(model),
    ClickedMenu: () => expandSidebar(model),
    ClickedDismissSidebar: () => ({
      model: modifyFields(model, { sidebar: () => "Collapsed" as const }),
    }),
    ClickedCollapseSidebar: () => ({
      model: modifyFields(model, { sidebarLayout: () => "Rail" as const }),
    }),
    ClickedExpandSidebar: () => ({
      model: modifyFields(model, { sidebarLayout: () => "Full" as const }),
    }),
    ConnectedWorkspaceFeed: () => {
      const live = modifyFields(model, { workspaceFeed: () => WorkspaceFeed.Live() });

      return WorkspaceFeed.guards.Lost(model.workspaceFeed)
        ? reloadWorkspace(live)
        : { model: live };
    },
    LostWorkspaceFeed: () => ({
      model: modifyFields(model, { workspaceFeed: () => WorkspaceFeed.Lost() }),
    }),
    ReceivedWorkspaceEvent: ({ event }) => receivedWorkspaceEvent(event)(model),
    GotChatMessage: ({ message: chatMessage }) =>
      Update.combine(model, [(current) => foldChat(current, chatMessage), settleChat]),
    GotNewAgentMessage: ({ message: newAgentMessage }) => foldNewAgent(model, newAgentMessage),
    GotDashboardMessage: ({ message: dashboardMessage }) => foldDashboard(model, dashboardMessage),
    GotPageListMessage: ({ message: pageListMessage }) => foldPageList(model, pageListMessage),
    GotEditorMessage: ({ message: editorMessage }) => foldEditor(model, editorMessage),
    GotNewPageMessage: ({ message: newPageMessage }) => foldNewPage(model, newPageMessage),
  });
