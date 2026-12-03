import { WebStreamEvent } from "@caw/plugin-web/web-message";
import { assert, describe, it } from "@effect/vitest";
import { agentId, chatMessage } from "../../../testing/fixtures.ts";
import {
  addMessages,
  Connection,
  connected,
  isBlank,
  lost,
  openedTranscript,
  receive,
  Turn,
} from "./transcript.ts";

const seqs = (messages: ReadonlyArray<{ readonly seq: number }>) =>
  messages.map((message) => message.seq);

const typing = (active: boolean) => WebStreamEvent.cases.Typing.make({ active });

const toolCall = (id: string, name: string) =>
  WebStreamEvent.cases.ToolCall.make({ id, name, input: {} });

describe("an Agent's transcript", () => {
  it("a message that arrives from the stream and from catching up shows once, in seq order", () => {
    const caughtUp = addMessages(openedTranscript(agentId, [chatMessage(1, "person", "Hello")]), [
      chatMessage(3, "agent", "Third"),
      chatMessage(2, "person", "Second"),
    ]);

    const received = receive(
      caughtUp,
      WebStreamEvent.cases.Message.make({ message: chatMessage(3, "agent", "Third") }),
    );

    assert.deepStrictEqual(seqs(received.messages), [1, 2, 3]);
    assert.strictEqual(received, caughtUp);
  });

  it("typing starts a turn that collects each tool call once and ends when typing stops", () => {
    const working = [typing(true), toolCall("call-1", "Read"), toolCall("call-1", "Read")].reduce(
      receive,
      openedTranscript(agentId, []),
    );

    assert.deepStrictEqual(
      working.turn,
      Turn.Working({ toolCalls: [{ id: "call-1", name: "Read" }] }),
    );
    assert.isFalse(isBlank(working));
    assert.deepStrictEqual(receive(working, typing(false)).turn, Turn.Idle());
  });

  it("a tool call shows even when the typing that started its turn was missed", () => {
    assert.deepStrictEqual(
      receive(openedTranscript(agentId, []), toolCall("call-1", "Read")).turn,
      Turn.Working({ toolCalls: [{ id: "call-1", name: "Read" }] }),
    );
  });

  it("a lost stream ends the turn it was showing, and a new connection is live", () => {
    const working = receive(connected(openedTranscript(agentId, [])), typing(true));
    const dropped = lost(working);

    assert.deepStrictEqual(dropped.turn, Turn.Idle());
    assert.deepStrictEqual(dropped.connection, Connection.Lost());
    assert.deepStrictEqual(connected(dropped).connection, Connection.Live());
  });

  it("a chat with nothing said and nothing happening is blank", () => {
    assert.isTrue(isBlank(openedTranscript(agentId, [])));
    assert.isFalse(isBlank(openedTranscript(agentId, [chatMessage(1, "person", "Hello")])));
  });
});
