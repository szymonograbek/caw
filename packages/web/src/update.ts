import type { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { Array, Option } from "effect";
import type { Runtime } from "foldkit";
import { Update } from "foldkit";
import { UrlRequest } from "foldkit/navigation";
import { modifyFields } from "foldkit/struct";
import { toString as urlToString } from "foldkit/url";
import type { AgentSummary } from "./features/agents/domain/agent.ts";
import { Page as ChatPage } from "./features/chat/model.ts";
import * as Chat from "./features/chat/update.ts";
import { OutMessage as ChatOutMessage } from "./features/chat/message.ts";
import type { Message as ChatMessage } from "./features/chat/message.ts";
import * as NewAgent from "./features/new-agent/update.ts";
import { OutMessage as NewAgentOutMessage } from "./features/new-agent/message.ts";
import type { Message as NewAgentMessage } from "./features/new-agent/message.ts";
import { agentRouter, AppRoute, routeLocale, urlToAppRoute } from "./route.ts";
import type { CawApi } from "./runtime/caw-api.ts";
import { LoadAgents, LoadExternal, PushUrl, ReplaceUrl } from "./command.ts";
import { Message } from "./message.ts";
import type { Model } from "./model.ts";
import { AgentList } from "./model.ts";

type UpdateReturn = Update.Return<Model, Message, CawApi>;

type Step = Update.Step<Model, Message, CawApi>;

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

/** Opens the chat of the route's Agent, keeps it when the Agent is the same, and drops it elsewhere. */
const syncChat: Step = (model) =>
  AppRoute.match(model.route, {
    Home: () => closeChat(model),
    Agent: ({ agentId }) => openChat(agentId)(model),
    NotFound: () => closeChat(model),
  });

const firstAgent = (agentList: AgentList) =>
  AgentList.match(agentList, {
    Loading: () => Option.none<AgentSummary>(),
    Failed: () => Option.none<AgentSummary>(),
    Loaded: ({ agents }) => Array.head(agents),
  });

/** Home has no page of its own once an Agent exists: it forwards to the first one. */
const forwardHome: Step = (model) =>
  AppRoute.match(model.route, {
    Home: () =>
      Option.match(firstAgent(model.agentList), {
        onNone: () => ({ model }),
        onSome: (agent) => ({ model, commands: [ReplaceUrl({ url: agentHref(model, agent) })] }),
      }),
    Agent: () => ({ model }),
    NotFound: () => ({ model }),
  });

const goTo =
  (route: AppRoute): Step =>
  (model) =>
    Update.combine(
      modifyFields(model, { route: () => route, sidebar: () => "Collapsed" as const }),
      [syncChat, forwardHome],
    );

export const init: Runtime.RoutingApplicationInit<Model, Message, void, CawApi> = (url) => {
  const route = urlToAppRoute(url);

  return Update.combine(
    {
      route,
      agentList: AgentList.Loading(),
      sidebar: "Collapsed",
      newAgent: NewAgent.init(),
      maybeChat: Option.none(),
      maybeLeavingChat: Option.none(),
    },
    [goTo(route), (model) => ({ model, commands: [LoadAgents()] })],
  );
};

const foldChat = Update.foldChild({
  update: Chat.update,
  read: (model: Model) => model.maybeChat,
  write: (model, chat) => modifyFields(model, { maybeChat: () => Option.some(chat) }),
  toParentMessage: toGotChatMessage,
  foldOutMessage: ChatOutMessage.match<Step>({
    RequestedNavigation: () => (model) => ({
      model: modifyFields(model, { sidebar: () => "Expanded" as const }),
    }),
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
    SucceededLoadAgents: ({ agents }) =>
      forwardHome(modifyFields(model, { agentList: () => AgentList.Loaded({ agents }) })),
    FailedLoadAgents: ({ problem }) => ({
      model: modifyFields(model, { agentList: () => AgentList.Failed({ problem }) }),
    }),
    ClickedRetryAgents: () => ({
      model: modifyFields(model, { agentList: () => AgentList.Loading() }),
      commands: [LoadAgents()],
    }),
    ClickedNewAgent: () => openNewAgent(model),
    ClickedMenu: () => ({ model: modifyFields(model, { sidebar: () => "Expanded" as const }) }),
    ClickedDismissSidebar: () => ({
      model: modifyFields(model, { sidebar: () => "Collapsed" as const }),
    }),
    GotChatMessage: ({ message: chatMessage }) =>
      Update.combine(model, [(current) => foldChat(current, chatMessage), settleChat]),
    GotNewAgentMessage: ({ message: newAgentMessage }) => foldNewAgent(model, newAgentMessage),
  });
