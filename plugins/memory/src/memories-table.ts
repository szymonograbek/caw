import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import type { Migration } from "@gloaming/caw-plugin-sdk/plugin";

export const memoriesTable = sqliteTable("plugin_memory_memories", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  scope: text("scope", { enum: ["global", "agent"] }).notNull(),
  /** The owning Agent; null exactly when `scope` is `global`. */
  agentId: text("agent_id"),
  title: text("title").notNull(),
  body: text("body").notNull(),
  pinned: integer("pinned", { mode: "boolean" }).notNull(),
  /** Epoch milliseconds. */
  createdAt: integer("created_at").notNull(),
  /** Epoch milliseconds of the last save or update. */
  updatedAt: integer("updated_at").notNull(),
  /** Epoch milliseconds of the last save, update or read. */
  lastUsedAt: integer("last_used_at").notNull(),
});

export const memoryMigrations: ReadonlyArray<Migration> = [
  {
    id: 1,
    name: "create_memories",
    run: Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;

      yield* sql`
        CREATE TABLE IF NOT EXISTS plugin_memory_memories (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          scope TEXT NOT NULL CHECK (scope IN ('global', 'conversation')),
          conversation_id TEXT,
          title TEXT NOT NULL,
          body TEXT NOT NULL,
          pinned INTEGER NOT NULL,
          created_at INTEGER NOT NULL,
          last_used_at INTEGER NOT NULL,
          CHECK ((scope = 'global') = (conversation_id IS NULL))
        )
      `;
      yield* sql`
        CREATE INDEX IF NOT EXISTS plugin_memory_memories_conversation
        ON plugin_memory_memories (conversation_id)
      `;
    }),
  },
  {
    id: 2,
    name: "scope_to_agent",
    /**
     * Agent ids equal the old top-level Conversation ids (core's `2_agents`),
     * so values carry over. sqlite cannot change a CHECK in place, so the
     * table is rebuilt; nothing references it, so foreign keys may stay on.
     */
    run: Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;

      yield* sql`
        CREATE TABLE plugin_memory_memories_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          scope TEXT NOT NULL CHECK (scope IN ('global', 'agent')),
          agent_id TEXT,
          title TEXT NOT NULL,
          body TEXT NOT NULL,
          pinned INTEGER NOT NULL,
          created_at INTEGER NOT NULL,
          last_used_at INTEGER NOT NULL,
          CHECK ((scope = 'global') = (agent_id IS NULL))
        )
      `;
      yield* sql`
        INSERT INTO plugin_memory_memories_new
          (id, scope, agent_id, title, body, pinned, created_at, last_used_at)
        SELECT id, CASE scope WHEN 'conversation' THEN 'agent' ELSE scope END, conversation_id,
          title, body, pinned, created_at, last_used_at
        FROM plugin_memory_memories
      `;
      yield* sql`DROP TABLE plugin_memory_memories`;
      yield* sql`ALTER TABLE plugin_memory_memories_new RENAME TO plugin_memory_memories`;
      yield* sql`
        CREATE INDEX plugin_memory_memories_agent ON plugin_memory_memories (agent_id)
      `;
    }),
  },
  {
    id: 3,
    name: "add_updated_at",
    /**
     * Existing rows take their creation time: understating how fresh a Memory
     * is only makes the agent check it against the Transcript more often.
     */
    run: Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;

      yield* sql`
        ALTER TABLE plugin_memory_memories ADD COLUMN updated_at INTEGER NOT NULL DEFAULT 0
      `;
      yield* sql`UPDATE plugin_memory_memories SET updated_at = created_at`;
    }),
  },
];
