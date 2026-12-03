import type { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { Option } from "effect";
import { Update } from "foldkit";
import { modifyFields } from "foldkit/struct";
import { Page as ChatPage } from "./features/chat/model.ts";
import * as Chat from "./features/chat/update.ts";
import type { Message as ChatMessage } from "./features/chat/message.ts";
import { agentRouter, AppRoute, routeLocale } from "./route.ts";
import { PushUrl } from "./command.ts";
import { Message } from "./message.ts";
import type { Model } from "./model.ts";
import { ChatSheet, mainAgentOf, sheetAgentOf } from "./model.ts";
import type { Step } from "./workspace-update.ts";

export const toGotChatMessage = (message: ChatMessage) => Message.GotChatMessage({ message });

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
export const settleChat: Step = (model) => ({
  model: Option.exists(model.maybeChat, (chat) => ChatPage.guards.Opening(chat.page))
    ? model
    : modifyFields(model, { maybeLeavingChat: () => Option.none() }),
});

const sheetChat: Step = (model) =>
  Option.match(sheetAgentOf(model), {
    onNone: () => closeChat(model),
    onSome: (agentId) => openChat(agentId)(model),
  });

/**
 * Whether a route has room for the chat sheet. Home keeps the Dashboard to
 * itself and an Agent's own page is a chat already, so neither takes one.
 */
export const takesSheet = (route: AppRoute): boolean =>
  AppRoute.match(route, {
    Home: () => false,
    Pages: () => true,
    Page: () => true,
    Agent: () => false,
    NotFound: () => true,
  });

/** Opens the chat on screen: the route's Agent's, else the sheet's; keeps it when it is the same. */
export const syncChat: Step = (model) =>
  AppRoute.match(model.route, {
    Home: () => closeChat(model),
    Pages: () => sheetChat(model),
    Page: () => sheetChat(model),
    Agent: ({ agentId }) => openChat(agentId)(model),
    NotFound: () => sheetChat(model),
  });

export const openSheet =
  (agentId: AgentId): Step =>
  (model) =>
    syncChat(modifyFields(model, { chatSheet: () => ChatSheet.Open({ agentId }) }));

export const closeSheet: Step = (model) =>
  syncChat(modifyFields(model, { chatSheet: () => ChatSheet.Closed() }));

const prefillChat =
  (text: string): Step =>
  (model) =>
    Update.foldChildStep({
      update: Chat.prefillDraft(text),
      read: (current: Model) => current.maybeChat,
      write: (current: Model, chat: NonNullable<Option.Option.Value<Model["maybeChat"]>>) =>
        modifyFields(current, { maybeChat: () => Option.some(chat) }),
      toParentMessage: toGotChatMessage,
    })(model);

/**
 * Goes to the Main Agent's own page with `text` in its composer for the person
 * to send or change. The chat opens now, so the page it reaches keeps it.
 */
export const askMainAgent =
  (text: string): Step =>
  (model) =>
    Option.match(mainAgentOf(model), {
      onNone: () => ({ model }),
      onSome: (agent) =>
        Update.combine(model, [
          openChat(agent.id),
          prefillChat(text),
          (current) => ({
            model: current,
            commands: [
              PushUrl({
                url: agentRouter({ locale: routeLocale(current.route), agentId: agent.id }),
              }),
            ],
          }),
        ]),
    });
