import { SqliteClient } from "@effect/sql-sqlite-bun";
import { Array, DateTime, Effect, Layer, Option, PubSub, Queue, Stream } from "effect";
import { TestClock } from "effect/testing";
import type { ChannelMessage } from "@gloaming/caw-plugin-sdk/channel";
import { ConversationPlace } from "@gloaming/caw-plugin-sdk/channel";
import { Agent } from "@gloaming/caw-plugin-sdk/agent";
import { Conversation, Session, SessionOwner } from "@gloaming/caw-plugin-sdk/conversation";
import { CawEvent } from "@gloaming/caw-plugin-sdk/events";
import {
  AgentId,
  ChannelMessageId,
  ChannelName,
  ConversationId,
  ExternalConversationId,
  HarnessName,
  ProfileName,
  SessionId,
} from "@gloaming/caw-plugin-sdk/ids";
import { Interceptor } from "@gloaming/caw-plugin-sdk/interceptors";
import type { PluginMessage } from "@gloaming/caw-plugin-sdk/plugin";
import { Caw, ConversationNotFound, PluginContext } from "@gloaming/caw-plugin-sdk/plugin";
import { Profile } from "@gloaming/caw-plugin-sdk/profile";
import type { Tool, ToolContext } from "@gloaming/caw-plugin-sdk/tool";
import transcript from "../index.ts";

export const agentA = AgentId.make("agent-a");

export const agentB = AgentId.make("agent-b");

export const sqlite = SqliteClient.layer({ filename: ":memory:" });

/** A Conversation bound to `agent`. */
export const conversationOf = (agent: AgentId, id: string) =>
  new Conversation({
    id: ConversationId.make(id),
    channel: ChannelName.make("web"),
    externalId: ExternalConversationId.make(`external-${id}`),
    parentId: Option.none(),
    agentId: agent,
    replyMode: "inline",
  });

const channelMessage = (
  conversation: Conversation,
  author: string,
  text: string,
): ChannelMessage => ({
  channel: conversation.channel,
  conversation: conversation.externalId,
  place: ConversationPlace.Room(),
  messageId: ChannelMessageId.make(`message-${text.length}`),
  author: { id: author, name: author },
  text,
  sentAt: DateTime.makeUnsafe(0),
  replyTo: Option.none(),
  attachments: [],
});

/** A person said `text` in `conversation`. */
export const said = (conversation: Conversation, author: string, text: string) =>
  CawEvent.MessageReceived({ conversation, message: channelMessage(conversation, author, text) });

/** The agent replied `text` in `conversation`. */
export const replied = (conversation: Conversation, text: string) =>
  CawEvent.ReplySent({ conversationId: conversation.id, messageIds: [], text });

/** A scheduled `prompt` was delivered to `conversation`. */
export const taskDelivered = (conversation: Conversation, prompt: string) =>
  CawEvent.TaskDelivered({ conversationId: conversation.id, prompt });

const session = (id: string, owner: SessionOwner) =>
  new Session({
    id: SessionId.make(id),
    owner,
    harness: HarnessName.make("claude"),
    profile: ProfileName.make("default"),
    status: "live",
    forkedFrom: Option.none(),
  });

export const inConversation = (conversation: Conversation): ToolContext => ({
  owner: SessionOwner.cases.Conversation.make({ conversationId: conversation.id }),
  agentId: conversation.agentId,
  sessionId: SessionId.make(`session-${conversation.id}`),
});

/** Waits on the real clock until `check` holds (2 s at most). */
const eventually = <E, R>(check: Effect.Effect<boolean, E, R>) =>
  Effect.flatMap(check, (holds) =>
    holds
      ? Effect.void
      : TestClock.withLive(Effect.sleep("5 millis")).pipe(
          Effect.andThen(Effect.fail("condition never held")),
        ),
  ).pipe(Effect.retry({ times: 400 }), Effect.orDie);

/**
 * Starts the plugin as core would, over `conversations`, with Events fed by
 * `publish`; `recorded` waits until they are handled.
 */
export const startPlugin = (conversations: ReadonlyArray<Conversation>) =>
  Effect.gen(function* () {
    const tools: Array<Tool> = [];
    const interceptors: Array<Interceptor> = [];
    const events = yield* Queue.unbounded<CawEvent>();
    const unused = Effect.die("not used by the transcript plugin");

    const caw = Layer.succeed(Caw)({
      registerChannel: () => unused,
      registerHarness: () => unused,
      registerTool: (tool) => Effect.sync(() => tools.push(tool)),
      registerInterceptor: (interceptor) => Effect.sync(() => interceptors.push(interceptor)),
      registerCliCommand: () => unused,
      registerProfiles: () => unused,
      events: Stream.fromQueue(events),
      bus: yield* PubSub.unbounded<PluginMessage>(),
      conversation: (id) =>
        Array.findFirst(conversations, (conversation) => conversation.id === id).pipe(
          Effect.fromOption,
          Effect.mapError(() => new ConversationNotFound({ conversationId: id })),
        ),
      send: () => unused,
      agents: unused,
      agent: () => unused,
      createAgent: () => unused,
      purpose: () => unused,
      setPurpose: () => unused,
      bindConversation: () => unused,
      deliverTask: () => unused,
      runBackgroundTurn: () => unused,
      answer: () => unused,
      eventLog: { after: () => Stream.die("not used by the transcript plugin"), latest: unused },
    });

    const pluginContext = Layer.succeed(PluginContext)({
      name: transcript.name,
      // The Plugin keeps no files of its own.
      dataDir: "/nonexistent",
      get: () => unused,
      set: () => unused,
      publishEvent: () => unused,
    });

    yield* Effect.forEach(transcript.migrations, (migration) => migration.run);
    yield* Layer.build(transcript.layer({}).pipe(Layer.provide(Layer.merge(caw, pluginContext))));

    const call = (context: ToolContext) => (name: string, input: Record<string, string | number>) =>
      Array.findFirst(tools, (tool) => tool.name === name).pipe(
        Effect.fromOption,
        Effect.orDie,
        Effect.flatMap((tool) => tool.run(input, context)),
      );

    const publish = (...published: ReadonlyArray<CawEvent>) => Queue.offerAll(events, published);

    /** Waits until `agent`'s Transcript holds `count` entries (at most 50). */
    const recorded = (agent: AgentId, count: number) =>
      eventually(
        call(inConversation(conversationOf(agent, "any")))("transcript_read", {
          from: 1,
          count: 50,
        }).pipe(
          Effect.map(
            (read) => read.split("\n").filter((line) => line.startsWith("#")).length >= count,
          ),
        ),
      );

    /** What the plugin adds to the system prompt of a Session opening for `agent`. */
    const openSession = (agent: AgentId) =>
      Effect.forEach(interceptors.filter(Interceptor.$is("SessionOpening")), (interceptor) =>
        interceptor.handle({
          agent: new Agent({
            id: agent,
            name: "discord room",
            description: Option.none(),
            profile: Option.none(),
          }),
          session: session("session-1", SessionOwner.cases.Background.make({ agentId: agent })),
          profile: new Profile({
            name: ProfileName.make("default"),
            harness: HarnessName.make("claude"),
            env: {},
            model: Option.none(),
            cwd: Option.none(),
            settingSources: Option.none(),
            effort: Option.none(),
          }),
        }),
      ).pipe(Effect.map((contributions) => contributions.flatMap((c) => c.systemPrompt)));

    return { call, publish, recorded, openSession };
  });
