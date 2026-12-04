import type { Effect, Layer, Option, PubSub, Scope, Stream } from "effect";
import { Context, Schema } from "effect";
import type { SqliteClient } from "@effect/sql-sqlite-bun";
import type { SqlClient, SqlError } from "effect/sql";
import type { Agent, AgentDescription } from "./agent.ts";
import type { Channel } from "./channel.ts";
import type { Conversation } from "./conversation.ts";
import type { CawEvent } from "./events.ts";
import type { EventKind, EventLog, EventName, LoggedEvent, PublishOptions } from "./event-log.ts";
import type { Harness, HarnessError } from "./harness.ts";
import type {
  AgentId,
  ChannelName,
  ConversationId,
  ExternalConversationId,
  PluginName,
  ProfileName,
} from "./ids.ts";
import type { Interceptor } from "./interceptors.ts";
import type { Profile } from "./profile.ts";
import type { PluginSetup } from "./setup.ts";
import type { Tool } from "./tool.ts";

/** One page of `caw guide <topic>`. Pure data, readable without a running daemon. */
export interface GuidePage {
  readonly topic: string;
  readonly summary: string;
  readonly body: string;
}

/** A numbered, idempotent migration for a Plugin's own `plugin_<name>_*` tables. */
export interface Migration {
  readonly id: number;
  readonly name: string;
  readonly run: Effect.Effect<void, SqlError.SqlError, SqlClient.SqlClient>;
}

export interface CliContext {
  /** From `CAW_CONVERSATION_ID` when the agent runs the CLI inside a Session. */
  readonly conversationId: Option.Option<ConversationId>;
  /** From `CAW_AGENT_ID` when an Agent runs the CLI inside any of its Sessions, Background Turns too. */
  readonly agentId: Option.Option<AgentId>;
  /** The invoking shell's working directory; resolve relative paths against it. */
  readonly cwd: string;
}

/** A usage or domain error; the CLI prints `message` and exits non-zero. */
export class CliCommandError extends Schema.TaggedError<
  CliCommandError,
  { readonly brand: unique symbol }
>()("CliCommandError", {
  message: Schema.String,
}) {}

/** `caw <name> ...args`, run inside the daemon. Returns what the CLI prints. */
export interface CliCommand {
  readonly name: string;
  readonly summary: string;
  readonly run: (
    args: ReadonlyArray<string>,
    context: CliContext,
  ) => Effect.Effect<string, CliCommandError>;
}

export type ProfileLookup = (name: ProfileName) => Effect.Effect<Option.Option<Profile>>;

/** A message between Plugins on the inter-plugin bus. */
export interface PluginMessage {
  readonly from: PluginName;
  readonly topic: string;
  readonly payload: unknown;
}

export class ConversationNotFound extends Schema.TaggedError<
  ConversationNotFound,
  { readonly brand: unique symbol }
>()("ConversationNotFound", { conversationId: Schema.String }) {}

export class AgentNotFound extends Schema.TaggedError<
  AgentNotFound,
  { readonly brand: unique symbol }
>()("AgentNotFound", { agentId: Schema.String }) {}

/** What `createAgent` needs; the Agent starts on the `default` profile. */
export interface NewAgent {
  readonly name: Agent["name"];
  /** Written to the Workspace's `CLAUDE.md`. */
  readonly purpose: Option.Option<string>;
  readonly description: Option.Option<AgentDescription>;
}

/**
 * Core's services for Plugins. Every `register*` lasts for the calling scope:
 * a Plugin's registrations disappear when the Plugin is disabled.
 */
export class Caw extends Context.Service<
  Caw,
  {
    readonly registerChannel: (channel: Channel) => Effect.Effect<void, never, Scope.Scope>;
    readonly registerHarness: (harness: Harness) => Effect.Effect<void, never, Scope.Scope>;
    /** Tools offered to every Session that opens while the Plugin is enabled. */
    readonly registerTool: (tool: Tool) => Effect.Effect<void, never, Scope.Scope>;
    readonly registerInterceptor: (
      interceptor: Interceptor,
    ) => Effect.Effect<void, never, Scope.Scope>;
    readonly registerCliCommand: (command: CliCommand) => Effect.Effect<void, never, Scope.Scope>;
    readonly registerProfiles: (lookup: ProfileLookup) => Effect.Effect<void, never, Scope.Scope>;
    readonly events: Stream.Stream<CawEvent>;
    readonly bus: PubSub.PubSub<PluginMessage>;
    readonly conversation: (
      id: ConversationId,
    ) => Effect.Effect<Conversation, ConversationNotFound>;
    /** Every Agent, ordered by name. */
    readonly agents: Effect.Effect<ReadonlyArray<Agent>>;
    readonly agent: (id: AgentId) => Effect.Effect<Agent, AgentNotFound>;
    /** Adds an Agent, as `caw agent add` does. */
    readonly createAgent: (agent: NewAgent) => Effect.Effect<Agent>;
    /** The Agent's purpose, its Workspace's `CLAUDE.md`; `None` when the Workspace has none. */
    readonly purpose: (id: AgentId) => Effect.Effect<Option.Option<string>, AgentNotFound>;
    /**
     * Replaces the Agent's purpose, as editing its `CLAUDE.md` does. Core ends
     * it with a newline, so `purpose` then reads it back with one.
     */
    readonly setPurpose: (id: AgentId, purpose: string) => Effect.Effect<void, AgentNotFound>;
    /**
     * Finds or creates the top-level, `inline` Conversation at a Channel place
     * and binds it to the Agent. Rebinding it from another Agent closes its
     * Sessions, as `caw conversation set --agent` does.
     */
    readonly bindConversation: (
      channel: ChannelName,
      externalId: ExternalConversationId,
      agentId: AgentId,
    ) => Effect.Effect<Conversation, AgentNotFound>;
    /** Posts a message to a Conversation outside any Turn. */
    readonly send: (
      conversationId: ConversationId,
      text: string,
    ) => Effect.Effect<void, ConversationNotFound>;
    /**
     * Delivers a scheduled prompt as a `<task>` Turn, following the
     * Conversation's Reply mode (a new thread when `threaded`).
     */
    readonly deliverTask: (
      conversationId: ConversationId,
      prompt: string,
    ) => Effect.Effect<void, ConversationNotFound>;
    /**
     * Runs one Background Turn: the Agent works on `prompt` in a fresh
     * Session, with its Workspace, profile, Memory and tools, and the Turn's
     * text comes back here. Nothing is posted to any Channel, and no
     * Conversation's Session changes.
     */
    readonly runBackgroundTurn: (
      agentId: AgentId,
      prompt: string,
    ) => Effect.Effect<string, HarnessError | AgentNotFound>;
    /**
     * Asks the Agent's Harness, on the Agent's profile, one question that it
     * answers as JSON for `schema` (`Harness.answer`), decoded with `schema`.
     * An answer that does not decode is a `HarnessError`.
     */
    readonly answer: <A, I>(request: {
      readonly agentId: AgentId;
      readonly prompt: string;
      readonly schema: Schema.Codec<A, I>;
    }) => Effect.Effect<A, HarnessError | AgentNotFound>;
    /** The durable Event log; publish to it with `PluginContext.publishEvent`. */
    readonly eventLog: EventLog;
  }
>()("@gloaming/caw-plugin-sdk/Caw") {}

/** A Plugin's identity, files and key-value store, provided to its own layer only. */
export class PluginContext extends Context.Service<
  PluginContext,
  {
    readonly name: PluginName;
    /**
     * The absolute directory for the Plugin's own files, `<CAW_HOME>/data/<name>`.
     * Core does not create it: the Plugin creates it before its first write.
     */
    readonly dataDir: string;
    readonly get: <A, I>(
      key: string,
      schema: Schema.Codec<A, I>,
    ) => Effect.Effect<Option.Option<A>>;
    readonly set: <A, I>(key: string, schema: Schema.Codec<A, I>, value: A) => Effect.Effect<void>;
    /**
     * Logs `<plugin name>.<name>` with `data` and wakes the log's readers. The
     * Event is in the log when this returns. `None` when `options.key` is
     * already logged for this type, so a Plugin that polls can publish again
     * after a crash without duplicates.
     */
    readonly publishEvent: (
      name: EventName,
      data: Schema.Json,
      options?: PublishOptions,
    ) => Effect.Effect<Option.Option<LoggedEvent>>;
  }
>()("@gloaming/caw-plugin-sdk/PluginContext") {}

/** `SqliteClient` is what Drizzle's `effect-sqlite-bun` driver needs for a Plugin's own tables. */
export type PluginServices = Caw | PluginContext | SqlClient.SqlClient | SqliteClient.SqliteClient;

/**
 * What a Plugin package default-exports. The layer's scope is the Plugin's
 * lifetime: disabling the Plugin closes it.
 */
export interface PluginDefinition<Settings> {
  readonly name: PluginName;
  /** Decodes `caw plugin set` values; must decode `{}` to the defaults. */
  readonly settings: Schema.Codec<Settings, unknown>;
  readonly migrations: ReadonlyArray<Migration>;
  readonly guide: ReadonlyArray<GuidePage>;
  /** The kinds of Event the Plugin publishes, for `caw event kinds`. Pure data, like `guide`. */
  readonly events: ReadonlyArray<EventKind>;
  /** A directory of agent skills loaded into every Session. */
  readonly skillDir: Option.Option<string>;
  /** The Plugin's part in `caw install`; leave it out for a feature Plugin. */
  readonly setup?: PluginSetup;
  readonly layer: (settings: Settings) => Layer.Layer<never, never, PluginServices>;
}

export const definePlugin = <Settings>(
  definition: PluginDefinition<Settings>,
): PluginDefinition<Settings> => definition;
