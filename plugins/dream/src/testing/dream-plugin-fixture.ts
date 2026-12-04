import { SqliteClient } from "@effect/sql-sqlite-bun";
import { Array, DateTime, Effect, Exit, Layer, Option, PubSub, Queue, Ref, Schema } from "effect";
import { TestClock } from "effect/testing";
import { ConversationPlace } from "@gloaming/caw-plugin-sdk/channel";
import { Agent } from "@gloaming/caw-plugin-sdk/agent";
import { Conversation } from "@gloaming/caw-plugin-sdk/conversation";
import { CawEvent } from "@gloaming/caw-plugin-sdk/events";
import { HarnessError } from "@gloaming/caw-plugin-sdk/harness";
import {
  AgentId,
  ChannelMessageId,
  ChannelName,
  ConversationId,
  ExternalConversationId,
} from "@gloaming/caw-plugin-sdk/ids";
import type { CliCommand, CliContext, PluginMessage } from "@gloaming/caw-plugin-sdk/plugin";
import {
  AgentNotFound,
  Caw,
  ConversationNotFound,
  PluginContext,
} from "@gloaming/caw-plugin-sdk/plugin";
import { Stream } from "effect";
import dream from "../index.ts";
import type { DreamSettings } from "../settings.ts";

const agentNamed = (name: string) =>
  new Agent({ id: AgentId.make(name), name, description: Option.none(), profile: Option.none() });

export const ada = agentNamed("ada");

export const bob = agentNamed("bob");

const roomOf = (agent: Agent) =>
  new Conversation({
    id: ConversationId.make(`room-of-${agent.id}`),
    channel: ChannelName.make("discord"),
    externalId: ExternalConversationId.make(`external-${agent.id}`),
    parentId: Option.none(),
    agentId: agent.id,
    replyMode: "inline",
  });

/** A person said `text` in `agent`'s room. */
export const said = (agent: Agent, text: string) =>
  CawEvent.MessageReceived({
    conversation: roomOf(agent),
    message: {
      channel: ChannelName.make("discord"),
      conversation: roomOf(agent).externalId,
      place: ConversationPlace.Room(),
      messageId: ChannelMessageId.make(text),
      author: { id: "u1", name: "Ada" },
      text,
      sentAt: DateTime.makeUnsafe(0),
      replyTo: Option.none(),
      attachments: [],
    },
  });

export const outside: CliContext = {
  conversationId: Option.none(),
  agentId: Option.none(),
  cwd: "/",
};

export const inRoomOf = (agent: Agent): CliContext => ({
  conversationId: Option.some(roomOf(agent).id),
  agentId: Option.some(agent.id),
  cwd: "/",
});

export const setTime = (iso: string) =>
  TestClock.setTime(DateTime.toEpochMillis(DateTime.makeUnsafe(iso)));

/** Waits on the real clock until `check` holds (2 s at most). */
const eventually = <E, R>(check: Effect.Effect<boolean, E, R>) =>
  Effect.flatMap(check, (holds) =>
    holds
      ? Effect.void
      : TestClock.withLive(Effect.sleep("5 millis")).pipe(
          Effect.andThen(Effect.fail("condition never held")),
        ),
  ).pipe(Effect.retry({ times: 400 }), Effect.orDie);

/** Gives the plugin's fibers a moment on the real clock, to show that nothing happens. */
export const settle = TestClock.withLive(Effect.sleep("50 millis"));

/** One Background Turn the plugin asked for. */
export interface RequestedTurn {
  readonly agentId: AgentId;
  readonly prompt: string;
}

/**
 * Starts the plugin as core would, over Agents `ada` and `bob`, with Events
 * fed by `publish`. Each Background Turn waits until the test `answer`s or
 * `fail`s it, in order.
 */
export const startPlugin = (settings: typeof DreamSettings.Encoded = {}) =>
  Effect.gen(function* () {
    const commands: Array<CliCommand> = [];
    const events = yield* Queue.unbounded<CawEvent>();
    const store = yield* Ref.make(new Map<string, string>());
    const turns = yield* Ref.make<ReadonlyArray<RequestedTurn>>([]);
    const outcomes = yield* Queue.unbounded<Exit.Exit<string, HarnessError>>();
    const agents = [ada, bob];
    const unused = Effect.die("not used by the dream plugin");

    const caw = Layer.succeed(Caw)({
      registerChannel: () => unused,
      registerHarness: () => unused,
      registerTool: () => unused,
      registerInterceptor: () => unused,
      registerCliCommand: (command) => Effect.sync(() => commands.push(command)),
      registerProfiles: () => unused,
      events: Stream.fromQueue(events),
      bus: yield* PubSub.unbounded<PluginMessage>(),
      conversation: (id) =>
        Array.findFirst(agents.map(roomOf), (room) => room.id === id).pipe(
          Effect.fromOption,
          Effect.mapError(() => new ConversationNotFound({ conversationId: id })),
        ),
      agents: Effect.succeed(agents),
      agent: () => unused,
      createAgent: () => unused,
      purpose: () => unused,
      setPurpose: () => unused,
      bindConversation: () => unused,
      send: () => unused,
      deliverTask: () => unused,
      runBackgroundTurn: (agentId, prompt) =>
        agents.some((agent) => agent.id === agentId)
          ? Ref.update(turns, (all) => [...all, { agentId, prompt }]).pipe(
              Effect.andThen(Queue.take(outcomes)),
              Effect.flatten,
            )
          : Effect.fail(new AgentNotFound({ agentId })),
      answer: () => unused,
      eventLog: { after: () => Stream.die("not used by the dream plugin"), latest: unused },
    });

    const pluginContext = Layer.succeed(PluginContext)({
      name: dream.name,
      // The Plugin keeps no files of its own.
      dataDir: "/nonexistent",
      get: (key, schema) =>
        Effect.map(Ref.get(store), (all) => Option.fromNullishOr(all.get(key))).pipe(
          Effect.flatMap(
            Option.match({
              onNone: () => Effect.succeedNone,
              onSome: (json) =>
                Effect.asSome(
                  Effect.orDie(Schema.decodeEffect(Schema.fromJsonString(schema))(json)),
                ),
            }),
          ),
        ),
      set: (key, schema, value) =>
        Effect.orDie(Schema.encodeEffect(Schema.fromJsonString(schema))(value)).pipe(
          Effect.flatMap((json) => Ref.update(store, (all) => new Map(all).set(key, json))),
        ),
      publishEvent: () => unused,
    });

    const decoded = yield* Schema.decodeEffect(dream.settings)(settings).pipe(Effect.orDie);

    yield* Layer.build(
      dream
        .layer(decoded)
        .pipe(
          Layer.provide(
            Layer.mergeAll(caw, pluginContext, SqliteClient.layer({ filename: ":memory:" })),
          ),
        ),
    );

    const command = Effect.fromOption(Array.head(commands)).pipe(Effect.orDie);

    /** `caw dream ...args` as `context` runs it. */
    const run = (args: ReadonlyArray<string>, context: CliContext = outside) =>
      Effect.flatMap(command, (found) => found.run(args, context));

    const publish = (...published: ReadonlyArray<CawEvent>) => Queue.offerAll(events, published);

    /** Waits until the plugin asked for `count` Background Turns, and returns them. */
    const turnsRequested = (count: number) =>
      eventually(Effect.map(Ref.get(turns), (all) => all.length >= count)).pipe(
        Effect.andThen(Ref.get(turns)),
      );

    /** Waits until `caw dream status` shows `agent`'s line matching `pattern`. */
    const statusShows = (agent: Agent, pattern: RegExp) =>
      eventually(
        Effect.map(run(["status"]), (text) =>
          text.split("\n").some((line) => line.startsWith(`${agent.id} `) && pattern.test(line)),
        ),
      );

    return {
      run,
      publish,
      turns,
      turnsRequested,
      statusShows,
      answer: (summary: string) => Queue.offer(outcomes, Exit.succeed(summary)),
      fail: (message: string) =>
        Queue.offer(
          outcomes,
          Exit.fail(new HarnessError({ harness: "fake", message, cause: undefined })),
        ),
    };
  });
