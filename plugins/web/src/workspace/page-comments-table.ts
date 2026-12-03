import type { Migration } from "@gloaming/caw-plugin-sdk/plugin";
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

export const commentThreadsTable = sqliteTable("plugin_web_comment_threads", {
  id: text("id").primaryKey(),
  pageId: text("page_id").notNull(),
  quote: text("quote").notNull(),
  prefix: text("prefix").notNull(),
  suffix: text("suffix").notNull(),
  /** Epoch milliseconds when the thread was resolved; null while it is open. */
  resolvedAt: integer("resolved_at"),
  /** Epoch milliseconds. */
  createdAt: integer("created_at").notNull(),
});

export const commentsTable = sqliteTable("plugin_web_comments", {
  id: text("id").primaryKey(),
  threadId: text("thread_id").notNull(),
  /** 1 for the comment that opened the thread, then one more for each reply. */
  position: integer("position").notNull(),
  /** The Agent that wrote it; null when the person did. */
  agentId: text("agent_id"),
  /** The Agent's name when it wrote the comment. */
  agentName: text("agent_name"),
  text: text("text").notNull(),
  /** Epoch milliseconds. */
  at: integer("at").notNull(),
});

export const commentsMigration: Migration = {
  id: 2,
  name: "create_comments",
  run: Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;

    yield* sql`
      CREATE TABLE IF NOT EXISTS plugin_web_comment_threads (
        id TEXT PRIMARY KEY,
        page_id TEXT NOT NULL,
        quote TEXT NOT NULL,
        prefix TEXT NOT NULL,
        suffix TEXT NOT NULL,
        resolved_at INTEGER,
        created_at INTEGER NOT NULL
      )
    `;
    yield* sql`
      CREATE INDEX IF NOT EXISTS plugin_web_comment_threads_page
      ON plugin_web_comment_threads (page_id, created_at)
    `;
    yield* sql`
      CREATE TABLE IF NOT EXISTS plugin_web_comments (
        id TEXT PRIMARY KEY,
        thread_id TEXT NOT NULL REFERENCES plugin_web_comment_threads (id),
        position INTEGER NOT NULL,
        agent_id TEXT,
        agent_name TEXT,
        text TEXT NOT NULL,
        at INTEGER NOT NULL,
        UNIQUE (thread_id, position),
        CHECK ((agent_id IS NULL) = (agent_name IS NULL))
      )
    `;
  }),
};
