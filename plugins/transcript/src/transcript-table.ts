import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";
import type { Migration } from "@gloaming/caw-plugin-sdk/plugin";

export const entriesTable = sqliteTable(
  "plugin_transcript_entries",
  {
    agentId: text("agent_id").notNull(),
    seq: integer("seq").notNull(),
    conversationId: text("conversation_id").notNull(),
    kind: text("kind", { enum: ["message", "reply", "task"] }).notNull(),
    /** The person's name, `agent` for replies, `schedule` for tasks. */
    author: text("author").notNull(),
    text: text("text").notNull(),
    /** Epoch milliseconds. */
    at: integer("at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.agentId, table.seq] })],
);

/**
 * The FTS5 index over `entriesTable.text`. It stores no text itself (external
 * content); its rowid is the entry's rowid, and a trigger keeps it in sync.
 */
export const entriesIndex = sqliteTable("plugin_transcript_fts", {
  rowid: integer("rowid").notNull(),
  text: text("text").notNull(),
});

export const transcriptMigrations: ReadonlyArray<Migration> = [
  {
    id: 1,
    name: "create_entries",
    run: Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;

      yield* sql`
        CREATE TABLE IF NOT EXISTS plugin_transcript_entries (
          agent_id TEXT NOT NULL,
          seq INTEGER NOT NULL CHECK (seq >= 1),
          conversation_id TEXT NOT NULL,
          kind TEXT NOT NULL CHECK (kind IN ('message', 'reply', 'task')),
          author TEXT NOT NULL,
          text TEXT NOT NULL,
          at INTEGER NOT NULL,
          PRIMARY KEY (agent_id, seq)
        )
      `;
      yield* sql`
        CREATE VIRTUAL TABLE IF NOT EXISTS plugin_transcript_fts USING fts5(
          text,
          content = 'plugin_transcript_entries',
          content_rowid = 'rowid',
          tokenize = 'porter unicode61 remove_diacritics 2'
        )
      `;
      yield* sql`
        CREATE TRIGGER IF NOT EXISTS plugin_transcript_entries_indexed
        AFTER INSERT ON plugin_transcript_entries BEGIN
          INSERT INTO plugin_transcript_fts (rowid, text) VALUES (new.rowid, new.text);
        END
      `;
    }),
  },
];
