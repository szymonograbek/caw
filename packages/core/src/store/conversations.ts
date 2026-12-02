import { Conversation, ReplyMode } from "@gloaming/caw-plugin-sdk/conversation";
import {
  AgentId,
  ChannelName,
  ConversationId,
  ExternalConversationId,
} from "@gloaming/caw-plugin-sdk/ids";
import { and, eq, or } from "drizzle-orm";
import { sqliteTable, text } from "drizzle-orm/sqlite-core";
import { Context, Effect, Layer, Option, Schema } from "effect";
import { Database } from "./database.ts";

const conversationsTable = sqliteTable("conversations", {
  id: text("id").primaryKey(),
  channel: text("channel").notNull(),
  externalId: text("external_id").notNull(),
  parentId: text("parent_id"),
  agentId: text("agent_id").notNull(),
  replyMode: text("reply_mode").notNull(),
  settingsJson: text("settings_json").notNull().default("{}"),
});

const ConversationRow = Schema.Struct({
  id: ConversationId,
  channel: ChannelName,
  externalId: ExternalConversationId,
  parentId: Schema.OptionFromNullOr(ConversationId),
  agentId: AgentId,
  replyMode: ReplyMode,
});

const decodeRow = Schema.decodeUnknownEffect(ConversationRow);

const toConversation = (row: typeof conversationsTable.$inferSelect) =>
  decodeRow(row).pipe(
    Effect.map((fields) => new Conversation(fields)),
    Effect.orDie,
  );

const firstConversation = (rows: ReadonlyArray<typeof conversationsTable.$inferSelect>) =>
  Option.match(Option.fromNullishOr(rows[0]), {
    onNone: () => Effect.succeedNone,
    onSome: (row) => Effect.asSome(toConversation(row)),
  });

/** Threads are one level below their top-level Conversation. */
const rootOrThread = (root: ConversationId) =>
  or(eq(conversationsTable.id, root), eq(conversationsTable.parentId, root));

/** The `conversations` table: one row per Channel place Caw has seen. */
export class Conversations extends Context.Service<
  Conversations,
  {
    readonly get: (id: ConversationId) => Effect.Effect<Option.Option<Conversation>>;
    readonly find: (
      channel: ChannelName,
      externalId: ExternalConversationId,
    ) => Effect.Effect<Option.Option<Conversation>>;
    readonly insert: (conversation: Conversation) => Effect.Effect<void>;
    /** The top-level Conversation `root` and its threads. */
    readonly withThreads: (root: ConversationId) => Effect.Effect<ReadonlyArray<Conversation>>;
    /** Binds the top-level Conversation `root` and its threads to the Agent. */
    readonly bindAgent: (root: ConversationId, agent: AgentId) => Effect.Effect<void>;
    readonly setReplyMode: (id: ConversationId, replyMode: ReplyMode) => Effect.Effect<void>;
  }
>()("@caw/core/Conversations") {
  static readonly layer = Layer.effect(
    Conversations,
    Effect.gen(function* () {
      const db = yield* Database;

      return {
        get: Effect.fn("Conversations.get")(function* (id: ConversationId) {
          const rows = yield* db
            .select()
            .from(conversationsTable)
            .where(eq(conversationsTable.id, id))
            .pipe(Effect.orDie);

          return yield* firstConversation(rows);
        }),
        find: Effect.fn("Conversations.find")(function* (
          channel: ChannelName,
          externalId: ExternalConversationId,
        ) {
          const rows = yield* db
            .select()
            .from(conversationsTable)
            .where(
              and(
                eq(conversationsTable.channel, channel),
                eq(conversationsTable.externalId, externalId),
              ),
            )
            .pipe(Effect.orDie);

          return yield* firstConversation(rows);
        }),
        insert: Effect.fn("Conversations.insert")(function* (conversation: Conversation) {
          yield* db
            .insert(conversationsTable)
            .values({
              id: conversation.id,
              channel: conversation.channel,
              externalId: conversation.externalId,
              parentId: Option.getOrNull(conversation.parentId),
              agentId: conversation.agentId,
              replyMode: conversation.replyMode,
            })
            .pipe(Effect.orDie);
        }),
        withThreads: Effect.fn("Conversations.withThreads")(function* (root: ConversationId) {
          const rows = yield* db
            .select()
            .from(conversationsTable)
            .where(rootOrThread(root))
            .pipe(Effect.orDie);

          return yield* Effect.forEach(rows, toConversation);
        }),
        bindAgent: Effect.fn("Conversations.bindAgent")(function* (
          root: ConversationId,
          agent: AgentId,
        ) {
          yield* db
            .update(conversationsTable)
            .set({ agentId: agent })
            .where(rootOrThread(root))
            .pipe(Effect.orDie);
        }),
        setReplyMode: Effect.fn("Conversations.setReplyMode")(function* (
          id: ConversationId,
          replyMode: ReplyMode,
        ) {
          yield* db
            .update(conversationsTable)
            .set({ replyMode })
            .where(eq(conversationsTable.id, id))
            .pipe(Effect.orDie);
        }),
      };
    }),
  );
}
