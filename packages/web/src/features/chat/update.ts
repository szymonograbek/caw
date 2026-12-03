import type { WebMessage } from "@caw/plugin-web/web-message";
import type { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { Array, Option, String } from "effect";
import type { Update } from "foldkit";
import { modifyFields } from "foldkit/struct";
import type { CawApi } from "../../runtime/caw-api.ts";
import {
  CatchUp,
  LoadHistory,
  PostMessage,
  RunSessionCommand,
  ScrollToNewest,
  WaitForLoadingGrace,
} from "./command.ts";
import { lastSeq, mergeMessages } from "./domain/transcript.ts";
import { Message, OutMessage } from "./message.ts";
import type { Conversation, Model, SessionCommand, ToolCall } from "./model.ts";
import { Connection, Notice, Outbox, Page, SessionRequest, Turn } from "./model.ts";

type UpdateReturn = Update.ReturnWithOutMessage<Model, Message, OutMessage, CawApi>;

type ConversationReturn = Update.Return<Conversation, Message, CawApi>;

/**
 * Opens an Agent's chat: its history loads first, then the live stream starts.
 * A placeholder shows only if the history outlasts the grace.
 */
export const init = (
  agentId: AgentId,
  initialDraft = "",
): Update.Return<Model, Message, CawApi> => ({
  model: { agentId, initialDraft, page: Page.Opening() },
  commands: [LoadHistory({ agentId }), WaitForLoadingGrace()],
});

const openConversation = (messages: ReadonlyArray<WebMessage>, draft: string): Conversation => ({
  messages,
  draft,
  outbox: Outbox.Empty(),
  turn: Turn.Idle(),
  connection: Connection.Connecting(),
  sessionRequest: SessionRequest.None(),
  maybeNotice: Option.none(),
});

/** Applies `handle` to the open conversation; before the history loads there is nothing to change. */
const inConversation = (
  model: Model,
  handle: (conversation: Conversation) => ConversationReturn,
): UpdateReturn =>
  Page.match(model.page, {
    Opening: () => ({ model }),
    Loading: () => ({ model }),
    Failed: () => ({ model }),
    Open: ({ conversation }) => {
      const handled = handle(conversation);

      return {
        ...handled,
        model: modifyFields(model, { page: () => Page.Open({ conversation: handled.model }) }),
      };
    },
  });

const appendMessages =
  (incoming: ReadonlyArray<WebMessage>) =>
  (conversation: Conversation): ConversationReturn => ({
    model: modifyFields(conversation, {
      messages: (messages) => mergeMessages(messages, incoming),
    }),
    commands: [ScrollToNewest()],
  });

const submitDraft =
  (agentId: AgentId) =>
  (conversation: Conversation): ConversationReturn => {
    const text = String.trim(conversation.draft);

    if (String.isEmpty(text) || Outbox.guards.Posting(conversation.outbox)) {
      return { model: conversation };
    }

    return {
      model: modifyFields(conversation, {
        draft: () => "",
        outbox: () => Outbox.Posting({ text }),
        maybeNotice: () => Option.none(),
      }),
      commands: [PostMessage({ agentId, text })],
    };
  };

/** A failed post gives the text back unless the person has started typing something else. */
const restoreDraft = (text: string, notice: Notice) => (conversation: Conversation) => ({
  model: modifyFields(conversation, {
    draft: (draft) => (String.isEmpty(draft) ? text : draft),
    outbox: () => Outbox.Empty(),
    maybeNotice: () => Option.some(notice),
  }),
});

const startTurn = (conversation: Conversation): ConversationReturn => ({
  model: modifyFields(conversation, {
    turn: (turn) => (Turn.guards.Working(turn) ? turn : Turn.Working({ toolCalls: [] })),
  }),
  commands: [ScrollToNewest()],
});

const addToolCall =
  (toolCall: ToolCall) =>
  (conversation: Conversation): ConversationReturn => {
    const known = Turn.match(conversation.turn, {
      Idle: () => [],
      Working: ({ toolCalls }) => toolCalls,
    });

    if (Array.some(known, (call) => call.id === toolCall.id)) {
      return { model: conversation };
    }

    return {
      model: modifyFields(conversation, {
        turn: () => Turn.Working({ toolCalls: [...known, toolCall] }),
      }),
      commands: [ScrollToNewest()],
    };
  };

const runSessionCommand =
  (agentId: AgentId, command: SessionCommand) =>
  (conversation: Conversation): ConversationReturn => {
    if (SessionRequest.guards.Running(conversation.sessionRequest)) {
      return { model: conversation };
    }

    return {
      model: modifyFields(conversation, {
        sessionRequest: () => SessionRequest.Running({ command }),
        maybeNotice: () => Option.none(),
      }),
      commands: [RunSessionCommand({ agentId, command })],
    };
  };

const finishSessionCommand = (notice: Notice) => (conversation: Conversation) => ({
  model: modifyFields(conversation, {
    sessionRequest: () => SessionRequest.None(),
    maybeNotice: () => Option.some(notice),
  }),
});

/** Puts `text` in the composer for the person to send or change; before the history loads there is no composer. */
export const prefillDraft =
  (text: string): Update.Step<Model, Message, CawApi> =>
  (model) => ({
    model: Page.match(model.page, {
      Opening: () => modifyFields(model, { initialDraft: () => text }),
      Loading: () => modifyFields(model, { initialDraft: () => text }),
      Failed: () => modifyFields(model, { initialDraft: () => text }),
      Open: ({ conversation }) =>
        modifyFields(model, {
          page: () =>
            Page.Open({ conversation: modifyFields(conversation, { draft: () => text }) }),
        }),
    }),
  });

export const update = (model: Model, message: Message): UpdateReturn =>
  Message.match<UpdateReturn>(message, {
    SucceededLoadHistory: ({ messages }) => ({
      model: modifyFields(model, {
        page: () => Page.Open({ conversation: openConversation(messages, model.initialDraft) }),
      }),
      commands: [ScrollToNewest()],
    }),
    FailedLoadHistory: ({ problem }) => ({
      model: modifyFields(model, { page: () => Page.Failed({ problem }) }),
    }),
    ElapsedLoadingGrace: () => ({
      model: Page.guards.Opening(model.page)
        ? modifyFields(model, { page: () => Page.Loading() })
        : model,
    }),
    ClickedRetryLoad: () => init(model.agentId, model.initialDraft),
    UpdatedDraft: ({ value }) =>
      inConversation(model, (conversation) => ({
        model: modifyFields(conversation, { draft: () => value }),
      })),
    SubmittedDraft: () => inConversation(model, submitDraft(model.agentId)),
    SucceededPostMessage: ({ message: posted }) =>
      inConversation(model, (conversation) =>
        appendMessages([posted])(modifyFields(conversation, { outbox: () => Outbox.Empty() })),
      ),
    FailedPostMessage: ({ text, problem }) =>
      inConversation(model, restoreDraft(text, Notice.PostFailed({ problem }))),
    ConnectedStream: () =>
      inConversation(model, (conversation) => ({
        model: modifyFields(conversation, { connection: () => Connection.Live() }),
        commands: [CatchUp({ agentId: model.agentId, after: lastSeq(conversation.messages) })],
      })),
    LostStream: () =>
      inConversation(model, (conversation) => ({
        model: modifyFields(conversation, {
          connection: () => Connection.Lost(),
          turn: () => Turn.Idle(),
        }),
      })),
    ReceivedMessage: ({ message: received }) => inConversation(model, appendMessages([received])),
    StartedTyping: () => inConversation(model, startTurn),
    StoppedTyping: () =>
      inConversation(model, (conversation) => ({
        model: modifyFields(conversation, { turn: () => Turn.Idle() }),
      })),
    ReceivedToolCall: ({ id, name }) => inConversation(model, addToolCall({ id, name })),
    SucceededCatchUp: ({ messages }) => inConversation(model, appendMessages(messages)),
    // The stream still delivers new messages; the gap stays until the next reconnect.
    FailedCatchUp: () => ({ model }),
    ClickedStop: () => inConversation(model, runSessionCommand(model.agentId, "stop")),
    ClickedNewSession: () => inConversation(model, runSessionCommand(model.agentId, "new")),
    SucceededSessionCommand: ({ text }) =>
      inConversation(model, finishSessionCommand(Notice.Answered({ text }))),
    FailedSessionCommand: ({ problem }) =>
      inConversation(model, finishSessionCommand(Notice.CommandFailed({ problem }))),
    ClickedDismissNotice: () =>
      inConversation(model, (conversation) => ({
        model: modifyFields(conversation, { maybeNotice: () => Option.none() }),
      })),
    ClickedClose: () => ({ model, outMessage: OutMessage.RequestedClose() }),
    CompletedScrollToNewest: () => ({ model }),
  });
