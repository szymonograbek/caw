import { WebMessage, WebStreamEvent } from "@caw/plugin-web/web-message";
import { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { Array, Option, Order, Schema } from "effect";
import { UiSchema } from "effect/ui";

const ToolCall = Schema.Struct({ id: Schema.String, name: Schema.String });

type ToolCall = typeof ToolCall.Type;

export const Turn = UiSchema.TaggedEnum({
  Idle: {},
  Working: { toolCalls: Schema.Array(ToolCall) },
});

export type Turn = typeof Turn.Type;

export const Connection = UiSchema.TaggedEnum({
  Connecting: {},
  Live: {},
  Lost: {},
});

export type Connection = typeof Connection.Type;

export const Transcript = Schema.Struct({
  agentId: AgentId,
  messages: Schema.Array(WebMessage),
  turn: Turn,
  connection: Connection,
});

export type Transcript = typeof Transcript.Type;

const bySeq = Order.mapInput(Order.Number, (message: WebMessage) => message.seq);

const mergeMessages = (
  transcript: ReadonlyArray<WebMessage>,
  incoming: ReadonlyArray<WebMessage>,
): ReadonlyArray<WebMessage> => {
  const known = new Set(transcript.map((message) => message.seq));

  const fresh = Array.dedupeWith(
    incoming.filter((message) => !known.has(message.seq)),
    (left, right) => left.seq === right.seq,
  );

  if (Array.isReadonlyArrayEmpty(fresh)) {
    return transcript;
  }

  return Array.sort([...transcript, ...fresh], bySeq);
};

export const lastSeq = (messages: ReadonlyArray<WebMessage>) =>
  Array.last(messages).pipe(
    Option.map((message) => message.seq),
    Option.getOrElse(() => 0),
  );

export const openedTranscript = (
  agentId: AgentId,
  messages: ReadonlyArray<WebMessage>,
): Transcript => ({
  agentId,
  messages,
  turn: Turn.Idle(),
  connection: Connection.Connecting(),
});

export const addMessages = (
  transcript: Transcript,
  incoming: ReadonlyArray<WebMessage>,
): Transcript => {
  const messages = mergeMessages(transcript.messages, incoming);

  return messages === transcript.messages ? transcript : { ...transcript, messages };
};

export const connected = (transcript: Transcript): Transcript =>
  Connection.guards.Live(transcript.connection)
    ? transcript
    : { ...transcript, connection: Connection.Live() };

export const lost = (transcript: Transcript): Transcript =>
  Connection.guards.Lost(transcript.connection) && Turn.guards.Idle(transcript.turn)
    ? transcript
    : { ...transcript, connection: Connection.Lost(), turn: Turn.Idle() };

const toolCallsOf = (turn: Turn): ReadonlyArray<ToolCall> =>
  Turn.match(turn, {
    Idle: () => [],
    Working: ({ toolCalls }) => toolCalls,
  });

const typing = (transcript: Transcript, active: boolean): Transcript => {
  if (active === Turn.guards.Working(transcript.turn)) {
    return transcript;
  }

  return { ...transcript, turn: active ? Turn.Working({ toolCalls: [] }) : Turn.Idle() };
};

const calledTool = (transcript: Transcript, toolCall: ToolCall): Transcript => {
  const known = toolCallsOf(transcript.turn);

  if (Array.some(known, (call) => call.id === toolCall.id)) {
    return transcript;
  }

  return { ...transcript, turn: Turn.Working({ toolCalls: [...known, toolCall] }) };
};

export const receive = (transcript: Transcript, event: WebStreamEvent): Transcript =>
  WebStreamEvent.match(event, {
    Message: ({ message }) => addMessages(transcript, [message]),
    Typing: ({ active }) => typing(transcript, active),
    ToolCall: ({ id, name }) => calledTool(transcript, { id, name }),
  });

export const isBlank = (transcript: Transcript) =>
  Array.isReadonlyArrayEmpty(transcript.messages) && Turn.guards.Idle(transcript.turn);
