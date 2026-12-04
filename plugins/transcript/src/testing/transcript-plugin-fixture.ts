import { BunFileSystem } from "@effect/platform-bun";
import { SqliteClient } from "@effect/sql-sqlite-bun";
import * as NodePath from "node:path";
import { Array, DateTime, Effect, FileSystem, Layer, Option, PubSub, Queue, Stream } from "effect";
import { TestClock } from "effect/testing";
import type { ChannelMessage } from "@gloaming/caw-plugin-sdk/channel";
import { ConversationPlace } from "@gloaming/caw-plugin-sdk/channel";
import { Agent } from "@gloaming/caw-plugin-sdk/agent";
import { Conversation, Session, SessionOwner } from "@gloaming/caw-plugin-sdk/conversation";
import { CawEvent } from "@gloaming/caw-plugin-sdk/events";
import { HarnessEvent, SessionStart } from "@gloaming/caw-plugin-sdk/harness";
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
import type { TranscriptSettings } from "../settings.ts";

export const agentA = AgentId.make("agent-a");

export const agentB = AgentId.make("agent-b");

/** An in-memory database, and the files the plugin keeps beside it. */
export const sqlite = Layer.merge(
  SqliteClient.layer({ filename: ":memory:" }),
  BunFileSystem.layer,
);

/** A database in a file of its own, which transcript_sql's query process can open. */
export const fileSqlite = Layer.unwrap(
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const dir = yield* fs.makeTempDirectoryScoped();

    return SqliteClient.layer({ filename: NodePath.join(dir, "caw.db") });
  }),
).pipe(Layer.provideMerge(BunFileSystem.layer));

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

/** A Session opened in `conversation`. */
export const conversationSessionOpened = (id: string, conversation: Conversation) =>
  CawEvent.SessionOpened({
    session: session(id, SessionOwner.cases.Conversation.make({ conversationId: conversation.id })),
    start: SessionStart.New(),
  });

/** A Background Turn's Session opened for `agent`. */
export const backgroundSessionOpened = (id: string, agent: AgentId) =>
  CawEvent.SessionOpened({
    session: session(id, SessionOwner.cases.Background.make({ agentId: agent })),
    start: SessionStart.New(),
  });

/** The Harness reported `event` in Session `id`. */
export const harnessReported = (id: string, event: HarnessEvent) =>
  CawEvent.HarnessEventReceived({ sessionId: SessionId.make(id), event });

/** The agent called `name` with `input` as call `callId` in Session `id`. */
export const toolCalled = (id: string, callId: string, name: string, input: string) =>
  harnessReported(id, HarnessEvent.ToolCall({ id: callId, name, input: { input } }));

/** Call `callId` in Session `id` returned `output`. */
export const toolReturned = (id: string, callId: string, output: string, isError: boolean) =>
  harnessReported(id, HarnessEvent.ToolResult({ id: callId, output, isError }));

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

/** The Transcript tools as `agent` calls them from a Background Turn. */
export const inBackground = (agent: AgentId): ToolContext => ({
  owner: SessionOwner.cases.Background.make({ agentId: agent }),
  agentId: agent,
  sessionId: SessionId.make(`background-${agent}`),
});

/**
 * Starts the plugin as core would, over `conversations` and with `settings`,
 * with Events fed by `publish`; `recorded` waits until they are handled.
 */
export const startPluginWith = (
  conversations: ReadonlyArray<Conversation>,
  settings: TranscriptSettings,
) =>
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

    const dataDir = yield* FileSystem.FileSystem.use((fs) => fs.makeTempDirectoryScoped());

    const pluginContext = Layer.succeed(PluginContext)({
      name: transcript.name,
      dataDir,
      get: () => unused,
      set: () => unused,
      publishEvent: () => unused,
    });

    yield* Effect.forEach(transcript.migrations, (migration) => migration.run);
    yield* Layer.build(
      transcript.layer(settings).pipe(Layer.provide(Layer.merge(caw, pluginContext))),
    );

    const call = (context: ToolContext) => (name: string, input: Record<string, string | number>) =>
      Array.findFirst(tools, (tool) => tool.name === name).pipe(
        Effect.fromOption,
        Effect.orDie,
        Effect.flatMap((tool) => tool.run(input, context)),
      );

    const publish = (...published: ReadonlyArray<CawEvent>) => Queue.offerAll(events, published);

    /** Every entry of `agent`'s Transcript, of any kind, as transcript_read shows them (at most 50). */
    const readAll = (agent: AgentId) =>
      call(inConversation(conversationOf(agent, "any")))("transcript_read", {
        from: 1,
        count: 50,
        include: "all",
      });

    /** Waits until `agent`'s Transcript holds `count` entries of any kind (at most 50). */
    const recorded = (agent: AgentId, count: number) =>
      eventually(
        readAll(agent).pipe(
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

    return { call, publish, recorded, readAll, openSession };
  });

/** Starts the plugin with its default settings: work is recorded. */
export const startPlugin = (conversations: ReadonlyArray<Conversation>) =>
  startPluginWith(conversations, { recordWork: true });
