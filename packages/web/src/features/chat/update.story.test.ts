import { Option } from "effect";
import { Command, expectOutMessage, given, message, model, story } from "foldkit/story";
import { describe, expect, test } from "vitest";
import { agentId, chatMessage, openChat } from "./chat-fixture.ts";
import { CatchUp, PostMessage, RunSessionCommand, ScrollToNewest } from "./command.ts";
import { Message, OutMessage } from "./message.ts";
import type { Conversation, Model } from "./model.ts";
import { Connection, Outbox, Page, SessionRequest, Turn } from "./model.ts";
import { prefillDraft, update } from "./update.ts";

const openConversation = (chat: Model): Conversation =>
  Page.match(chat.page, {
    Opening: () => expect.fail("the chat is still opening"),
    Loading: () => expect.fail("the chat is still loading"),
    Failed: () => expect.fail("the chat failed to load"),
    Open: ({ conversation: open }) => open,
  });

const seqs = (chat: Model) => openConversation(chat).messages.map((shown) => shown.seq);

describe("sending", () => {
  test("submitting the draft posts it once, clears the composer and shows the stored message", () => {
    const posted = chatMessage(2, "person", "What is on today?");

    story(
      update,
      given(openChat({ draft: "  What is on today?  " })),
      message(Message.SubmittedDraft()),
      model((chat) => {
        expect(openConversation(chat).draft).toBe("");
        expect(openConversation(chat).outbox).toEqual(
          Outbox.Posting({ text: "What is on today?" }),
        );
      }),
      Command.expectExact(PostMessage),
      Command.resolve(PostMessage, Message.SucceededPostMessage({ message: posted })),
      Command.resolve(ScrollToNewest, Message.CompletedScrollToNewest()),
      model((chat) => {
        expect(seqs(chat)).toEqual([1, 2]);
        expect(openConversation(chat).outbox).toEqual(Outbox.Empty());
      }),
    );
  });

  test("a second submit while the first is posting sends nothing", () => {
    story(
      update,
      given(openChat({ draft: "Again", outbox: Outbox.Posting({ text: "First" }) })),
      message(Message.SubmittedDraft()),
      Command.expectNone(),
    );
  });

  test("a blank draft sends nothing", () => {
    story(
      update,
      given(openChat({ draft: "   " })),
      message(Message.SubmittedDraft()),
      Command.expectNone(),
    );
  });

  test("a failed post gives the text back and says why", () => {
    story(
      update,
      given(openChat({ draft: "Plan my week" })),
      message(Message.SubmittedDraft()),
      Command.resolve(
        PostMessage,
        Message.FailedPostMessage({ text: "Plan my week", problem: "Unavailable" }),
      ),
      model((chat) => {
        expect(openConversation(chat).draft).toBe("Plan my week");
        expect(Option.isSome(openConversation(chat).maybeNotice)).toBe(true);
      }),
    );
  });
});

describe("live stream", () => {
  test("a message that arrives from the stream and from catching up shows once, in seq order", () => {
    story(
      update,
      given(openChat({ connection: Connection.Connecting() })),
      message(Message.ConnectedStream()),
      Command.resolve(
        CatchUp,
        Message.SucceededCatchUp({
          messages: [chatMessage(3, "agent", "Third"), chatMessage(2, "person", "Second")],
        }),
      ),
      Command.resolve(ScrollToNewest, Message.CompletedScrollToNewest()),
      message(Message.ReceivedMessage({ message: chatMessage(3, "agent", "Third") })),
      Command.resolve(ScrollToNewest, Message.CompletedScrollToNewest()),
      model((chat) => {
        expect(seqs(chat)).toEqual([1, 2, 3]);
        expect(openConversation(chat).connection).toEqual(Connection.Live());
      }),
    );
  });

  test("catching up asks only for what came after the newest message", () => {
    story(
      update,
      given(openChat({ connection: Connection.Lost() })),
      message(Message.ConnectedStream()),
      Command.expectHas(CatchUp({ agentId, after: 1 })),
      Command.resolve(CatchUp, Message.SucceededCatchUp({ messages: [] })),
      Command.resolve(ScrollToNewest, Message.CompletedScrollToNewest()),
    );
  });

  test("typing starts a turn that collects each tool call once and ends when typing stops", () => {
    story(
      update,
      given(openChat({})),
      message(Message.StartedTyping()),
      Command.resolve(ScrollToNewest, Message.CompletedScrollToNewest()),
      message(Message.ReceivedToolCall({ id: "call-1", name: "Read" })),
      Command.resolve(ScrollToNewest, Message.CompletedScrollToNewest()),
      message(Message.ReceivedToolCall({ id: "call-1", name: "Read" })),
      model((chat) => {
        expect(openConversation(chat).turn).toEqual(
          Turn.Working({ toolCalls: [{ id: "call-1", name: "Read" }] }),
        );
      }),
      message(Message.StoppedTyping()),
      model((chat) => {
        expect(openConversation(chat).turn).toEqual(Turn.Idle());
      }),
    );
  });

  test("a lost stream ends the turn it was showing", () => {
    story(
      update,
      given(openChat({ turn: Turn.Working({ toolCalls: [] }) })),
      message(Message.LostStream()),
      model((chat) => {
        expect(openConversation(chat).turn).toEqual(Turn.Idle());
        expect(openConversation(chat).connection).toEqual(Connection.Lost());
      }),
    );
  });
});

describe("session commands", () => {
  test("Stop asks Caw to stop the turn, and Caw's answer shows as a notice", () => {
    story(
      update,
      given(openChat({ turn: Turn.Working({ toolCalls: [] }) })),
      message(Message.ClickedStop()),
      Command.expectExact(RunSessionCommand),
      Command.resolve(
        RunSessionCommand({ agentId, command: "stop" }),
        Message.SucceededSessionCommand({ text: "Stopped." }),
      ),
      model((chat) => {
        expect(openConversation(chat).sessionRequest).toEqual(SessionRequest.None());
        expect(Option.isSome(openConversation(chat).maybeNotice)).toBe(true);
      }),
    );
  });

  test("a second Stop while the first runs sends nothing", () => {
    story(
      update,
      given(openChat({ sessionRequest: SessionRequest.Running({ command: "stop" }) })),
      message(Message.ClickedStop()),
      Command.expectNone(),
    );
  });

  test("closing asks the parent to close the chat", () => {
    story(
      update,
      given(openChat({})),
      message(Message.ClickedClose()),
      expectOutMessage(OutMessage.RequestedClose()),
    );
  });
});

describe("opening", () => {
  test("opening a chat shows no placeholder until the history has taken a while", () => {
    story(
      update,
      given({ agentId, initialDraft: "", page: Page.Opening() }),
      model((chat) => expect(chat.page).toEqual(Page.Opening())),
      message(Message.ElapsedLoadingGrace()),
      model((chat) => expect(chat.page).toEqual(Page.Loading())),
    );
  });

  test("history that arrives within the grace opens the chat with no placeholder in between", () => {
    story(
      update,
      given({ agentId, initialDraft: "", page: Page.Opening() }),
      message(Message.SucceededLoadHistory({ messages: [chatMessage(1, "person", "Hello")] })),
      Command.resolve(ScrollToNewest, Message.CompletedScrollToNewest()),
      message(Message.ElapsedLoadingGrace()),
      model((chat) => expect(seqs(chat)).toEqual([1])),
    );
  });

  test("text handed to a chat before its history arrived starts in the composer", () => {
    story(
      update,
      given(
        prefillDraft("Build my dashboard")({ agentId, initialDraft: "", page: Page.Opening() })
          .model,
      ),
      message(Message.SucceededLoadHistory({ messages: [] })),
      Command.resolve(ScrollToNewest, Message.CompletedScrollToNewest()),
      model((chat) => expect(openConversation(chat).draft).toBe("Build my dashboard")),
    );
  });
});
