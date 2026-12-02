import { SqliteClient } from "@effect/sql-sqlite-bun";
import { Array, Effect, Layer, Option, PubSub, Stream } from "effect";
import { Conversation, Session } from "@gloaming/caw-plugin-sdk/conversation";
import { Agent } from "@gloaming/caw-plugin-sdk/agent";
import {
  AgentId,
  ChannelName,
  ConversationId,
  ExternalConversationId,
  HarnessName,
  ProfileName,
  SessionId,
} from "@gloaming/caw-plugin-sdk/ids";
import { Interceptor } from "@gloaming/caw-plugin-sdk/interceptors";
import type { CliCommand, PluginMessage } from "@gloaming/caw-plugin-sdk/plugin";
import { Caw, PluginContext } from "@gloaming/caw-plugin-sdk/plugin";
import { Profile } from "@gloaming/caw-plugin-sdk/profile";
import type { Tool, ToolContext } from "@gloaming/caw-plugin-sdk/tool";
import memory from "../index.ts";

interface Registered {
  readonly tools: Array<Tool>;
  readonly interceptors: Array<Interceptor>;
  readonly commands: Array<CliCommand>;
}

/** Starts the plugin as core would: migrations first, then its layer with a fake Caw. */
export const startPlugin = Effect.gen(function* () {
  const registered: Registered = { tools: [], interceptors: [], commands: [] };
  const unused = Effect.die("not used by the memory plugin");

  const caw = Layer.succeed(Caw)({
    registerChannel: () => unused,
    registerHarness: () => unused,
    registerTool: (tool) => Effect.sync(() => registered.tools.push(tool)),
    registerInterceptor: (interceptor) =>
      Effect.sync(() => registered.interceptors.push(interceptor)),
    registerCliCommand: (command) => Effect.sync(() => registered.commands.push(command)),
    registerProfiles: () => unused,
    events: Stream.empty,
    bus: yield* PubSub.unbounded<PluginMessage>(),
    conversation: () => unused,
    send: () => unused,
    agents: unused,
    agent: () => unused,
    createAgent: () => unused,
    bindConversation: () => unused,
    deliverTask: () => unused,
  });

  const pluginContext = Layer.succeed(PluginContext)({
    name: memory.name,
    get: () => unused,
    set: () => unused,
  });

  yield* Effect.forEach(memory.migrations, (migration) => migration.run);
  yield* Layer.build(memory.layer({}).pipe(Layer.provide(Layer.merge(caw, pluginContext))));

  return registered;
});

export const sqlite = SqliteClient.layer({ filename: ":memory:" });

export const agentA = AgentId.make("agent-a");

export const agentB = AgentId.make("agent-b");

/** A Conversation bound to `agent`; its id is irrelevant to Memory. */
export const inConversation = (agent: AgentId, id = `room-of-${agent}`): ToolContext => ({
  conversationId: ConversationId.make(id),
  agentId: agent,
  sessionId: SessionId.make(`session-${id}`),
});

export const call =
  (registered: Registered, context: ToolContext) =>
  (name: string, input: Record<string, string | number | boolean>) =>
    Array.findFirst(registered.tools, (tool) => tool.name === name).pipe(
      Effect.fromOption,
      Effect.orDie,
      Effect.flatMap((tool) => tool.run(input, context)),
    );

const conversationOf = (agent: AgentId) =>
  new Conversation({
    id: ConversationId.make(`room-of-${agent}`),
    channel: ChannelName.make("discord"),
    externalId: ExternalConversationId.make(`external-${agent}`),
    parentId: Option.none(),
    agentId: agent,
    replyMode: "threaded",
  });

/** What the plugin adds to the system prompt of a Session opening for `agent`. */
export const openSession = (registered: Registered, agent: AgentId) =>
  Effect.forEach(registered.interceptors.filter(Interceptor.$is("SessionOpening")), (interceptor) =>
    interceptor.handle({
      conversation: conversationOf(agent),
      agent: new Agent({ id: agent, name: "discord room", profile: Option.none() }),
      session: new Session({
        id: SessionId.make("session-1"),
        conversationId: conversationOf(agent).id,
        harness: HarnessName.make("claude"),
        profile: ProfileName.make("default"),
        status: "live",
        forkedFrom: Option.none(),
      }),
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

export const exportMemories = (registered: Registered, args: ReadonlyArray<string>) =>
  Array.findFirst(registered.commands, (command) => command.name === "memory").pipe(
    Effect.fromOption,
    Effect.orDie,
    Effect.flatMap((command) =>
      command.run(["export", ...args], { conversationId: Option.none(), cwd: "/" }),
    ),
  );
