import {
  Array,
  DateTime,
  Effect,
  Exit,
  Layer,
  Option,
  PubSub,
  Ref,
  Schema,
  Scope,
  Stream,
} from "effect";
import { TestClock } from "effect/testing";
import { SqlClient } from "effect/sql";
import { Conversation } from "@gloaming/caw-plugin-sdk/conversation";
import type { EventCursor } from "@gloaming/caw-plugin-sdk/event-log";
import { EventSeq, EventType, LoggedEvent } from "@gloaming/caw-plugin-sdk/event-log";
import { HarnessError } from "@gloaming/caw-plugin-sdk/harness";
import {
  AgentId,
  ChannelName,
  ConversationId,
  ExternalConversationId,
} from "@gloaming/caw-plugin-sdk/ids";
import type { CliContext, PluginMessage } from "@gloaming/caw-plugin-sdk/plugin";
import { Caw, ConversationNotFound, PluginContext } from "@gloaming/caw-plugin-sdk/plugin";
import triggers from "../index.ts";

export const room = ConversationId.make("room-1");

const ada = AgentId.make("ada");

const inRoom: CliContext = {
  conversationId: Option.some(room),
  agentId: Option.some(ada),
  cwd: "/",
};

/** A Background Turn of the Trigger's Agent, which has no Conversation. */
export const inBackground: CliContext = {
  conversationId: Option.none(),
  agentId: Option.some(ada),
  cwd: "/",
};

export const asOtherAgent: CliContext = {
  conversationId: Option.none(),
  agentId: Option.some(AgentId.make("bob")),
  cwd: "/",
};

export const outside: CliContext = {
  conversationId: Option.none(),
  agentId: Option.none(),
  cwd: "/",
};

interface Delivery {
  readonly conversationId: ConversationId;
  readonly text: string;
}

/** What the small model answers a condition prompt with, as JSON. */
export type Answerer = (prompt: string) => Effect.Effect<unknown, HarnessError>;

export const answering =
  (matches: boolean, reason: string): Answerer =>
  () =>
    Effect.succeed({ matches, reason });

const modelDown = new HarnessError({ harness: "fake", message: "model down", cause: undefined });

export const failing: Answerer = () => Effect.fail(modelDown);

/** What the Agent does in a Background Turn on `prompt`; its text is returned. */
export type TurnWork = (prompt: string) => Effect.Effect<string, HarnessError>;

export const failingTurn: TurnWork = () => Effect.fail(modelDown);

/**
 * The fake core, which outlives Plugin restarts: its Event log, key-value
 * store, Conversations and migrated tables, and what the Plugin asked of it.
 */
export interface Core {
  readonly log: Ref.Ref<ReadonlyArray<LoggedEvent>>;
  readonly wakes: PubSub.PubSub<void>;
  readonly kv: Map<string, string>;
  readonly conversations: Set<string>;
  readonly deliveries: Array<Delivery>;
  /** Every condition prompt the Plugin sent. */
  readonly questions: Array<string>;
  /** Every Background Turn's prompt, when the Turn started. */
  readonly backgroundPrompts: Array<string>;
  answer: Answerer;
  work: TurnWork;
  /** While false, deliveries never finish, as when the daemon dies mid-delivery. */
  delivering: boolean;
}

export const makeCore = Effect.gen(function* () {
  const core: Core = {
    log: yield* Ref.make<ReadonlyArray<LoggedEvent>>([]),
    wakes: yield* PubSub.sliding<void>({ capacity: 1, replay: 1 }),
    kv: new Map(),
    conversations: new Set([room]),
    deliveries: [],
    questions: [],
    backgroundPrompts: [],
    answer: answering(true, "It matches."),
    work: () => Effect.succeed("Done."),
    delivering: true,
  };

  yield* PubSub.publish(core.wakes, undefined);
  // Core records each migration it ran, so it runs them once, not at every start.
  yield* Effect.forEach(triggers.migrations, (migration) => migration.run);

  return core;
});

/** Logs an Event at the current time, as `publishEvent` does. */
export const publish = (core: Core, type: string, data: Schema.Json) =>
  Effect.gen(function* () {
    const at = yield* DateTime.now;
    const events = yield* Ref.get(core.log);

    const event = new LoggedEvent({
      seq: EventSeq.make(events.length + 1),
      type: EventType.make(type),
      data,
      at,
    });

    yield* Ref.set(core.log, [...events, event]);
    yield* PubSub.publish(core.wakes, undefined);

    return event;
  });

const conversationRecord = (id: ConversationId) =>
  new Conversation({
    id,
    channel: ChannelName.make("discord"),
    externalId: ExternalConversationId.make(`external-${id}`),
    parentId: Option.none(),
    agentId: ada,
    replyMode: "threaded",
  });

/** Starts the Plugin in its own scope, as core does when it enables it. */
export const startPlugin = (core: Core) =>
  Effect.gen(function* () {
    const unused = Effect.die("not used by the triggers plugin");
    const commands: Array<Parameters<Caw["Service"]["registerCliCommand"]>[0]> = [];

    const known = (id: ConversationId) =>
      core.conversations.has(id)
        ? Effect.succeed(conversationRecord(id))
        : Effect.fail(new ConversationNotFound({ conversationId: id }));

    /** Replays and follows the log from a cursor, as core's Event log does. */
    const after = (seq: EventCursor) =>
      Stream.unwrap(
        Effect.map(Ref.make<number>(seq), (cursor) =>
          Stream.fromPubSub(core.wakes).pipe(
            Stream.flatMap(() =>
              Stream.fromIterableEffect(
                Effect.gen(function* () {
                  const from = yield* Ref.get(cursor);
                  const unread = (yield* Ref.get(core.log)).filter((event) => event.seq > from);

                  yield* Option.match(Array.last(unread), {
                    onNone: () => Effect.void,
                    onSome: (last) => Ref.set(cursor, last.seq),
                  });

                  return unread;
                }),
              ),
            ),
          ),
        ),
      );

    const caw = Layer.succeed(Caw)({
      registerChannel: () => unused,
      registerHarness: () => unused,
      registerTool: () => unused,
      registerInterceptor: () => unused,
      registerCliCommand: (command) => Effect.sync(() => commands.push(command)),
      registerProfiles: () => unused,
      events: Stream.empty,
      bus: yield* PubSub.unbounded<PluginMessage>(),
      conversation: known,
      agents: unused,
      agent: () => unused,
      createAgent: () => unused,
      purpose: () => unused,
      setPurpose: () => unused,
      bindConversation: () => unused,
      send: () => unused,
      deliverTask: (conversationId, text) =>
        known(conversationId).pipe(
          Effect.andThen(core.delivering ? Effect.void : Effect.never),
          Effect.andThen(Effect.sync(() => core.deliveries.push({ conversationId, text }))),
        ),
      runBackgroundTurn: (agentId, prompt) =>
        agentId === ada
          ? Effect.sync(() => core.backgroundPrompts.push(prompt)).pipe(
              Effect.andThen(Effect.suspend(() => core.work(prompt))),
            )
          : unused,
      answer: (request) =>
        Effect.sync(() => core.questions.push(request.prompt)).pipe(
          Effect.andThen(Effect.suspend(() => core.answer(request.prompt))),
          Effect.flatMap((json) =>
            Schema.decodeUnknownEffect(request.schema)(json).pipe(
              Effect.mapError(
                (cause) => new HarnessError({ harness: "fake", message: "bad answer", cause }),
              ),
            ),
          ),
        ),
      eventLog: {
        after,
        latest: Effect.map(Ref.get(core.log), (events) =>
          Option.match(Array.last(events), { onNone: () => 0 as const, onSome: (e) => e.seq }),
        ),
      },
    });

    const pluginContext = Layer.succeed(PluginContext)({
      name: triggers.name,
      // The Plugin keeps no files of its own.
      dataDir: "/nonexistent",
      get: (key, schema) =>
        Option.match(Option.fromUndefinedOr(core.kv.get(key)), {
          onNone: () => Effect.succeedNone,
          onSome: (json) =>
            Effect.asSome(Effect.orDie(Schema.decodeEffect(Schema.fromJsonString(schema))(json))),
        }),
      set: (key, schema, value) =>
        Effect.orDie(Schema.encodeEffect(Schema.fromJsonString(schema))(value)).pipe(
          Effect.flatMap((json) => Effect.sync(() => core.kv.set(key, json))),
        ),
      publishEvent: () => unused,
    });

    const scope = yield* Scope.make();

    yield* Layer.buildWithScope(
      triggers.layer({}).pipe(Layer.provide(Layer.merge(caw, pluginContext))),
      scope,
    );

    const command = Effect.orDie(Effect.fromOption(Array.head(commands)));

    return {
      /** `caw trigger ...args` as `context` runs it. */
      run: (args: ReadonlyArray<string>, context: CliContext = inRoom) =>
        Effect.flatMap(command, (found) => found.run(args, context)),
      stop: Scope.close(scope, Exit.void),
    };
  });

/** Waits on the real clock until `check` holds (2 s at most). */
export const eventually = <E, R>(check: Effect.Effect<boolean, E, R>) =>
  Effect.flatMap(check, (holds) =>
    holds
      ? Effect.void
      : TestClock.withLive(Effect.sleep("5 millis")).pipe(
          Effect.andThen(Effect.fail("condition never held")),
        ),
  ).pipe(Effect.retry({ times: 400 }), Effect.orDie);

/** Gives the Plugin's fiber a moment on the real clock, to show that nothing happens. */
export const settle = TestClock.withLive(Effect.sleep("50 millis"));

export interface FiringRow {
  readonly trigger_id: string;
  readonly event_seq: number;
  readonly status: string;
  readonly reason: string | null;
}

/** The firings the Plugin recorded, by Event. */
export const firings = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  return yield* sql<FiringRow>`
    SELECT trigger_id, event_seq, status, reason FROM plugin_triggers_firings ORDER BY event_seq
  `;
});
