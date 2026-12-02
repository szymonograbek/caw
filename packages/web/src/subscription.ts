import { Subscription } from "foldkit";
import { subscriptions as chatSubscriptions } from "./features/chat/subscription.ts";
import { Message } from "./message.ts";
import type { Model } from "./model.ts";

export const subscriptions = Subscription.lift(chatSubscriptions)<Model, Message>({
  read: (model) => model.maybeChat,
  toParentMessage: (message) => Message.GotChatMessage({ message }),
});
