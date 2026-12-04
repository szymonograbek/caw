import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";
import type { Migration } from "@gloaming/caw-plugin-sdk/plugin";
import { EntryKind } from "./transcript-entry.ts";

export const entriesTable = sqliteTable(
  "plugin_transcript_entries",
  {
    agentId: text("agent_id").notNull(),
    seq: integer("seq").notNull(),
    /** `NULL` for a Background Turn's entries, which belong to no Conversation. */
    conversationId: text("conversation_id"),
    /** The Session a tool or background entry happened in; `NULL` for what was said. */
    sessionId: text("session_id"),
    kind: text("kind", { enum: EntryKind.literals }).notNull(),
    /** The person's name, `agent`, `schedule`, `tool` or `background`. */
    author: text("author").notNull(),
    text: text("text").notNull(),
    /** The tool's name as the Harness reports it, on tool calls and results only. */
    tool: text("tool"),
    /** Pairs a tool call with its result. */
    callId: text("call_id"),
    isError: integer("is_error", { mode: "boolean" }).notNull().default(false),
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

const indexNewEntries = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  yield* sql`
    CREATE TRIGGER IF NOT EXISTS plugin_transcript_entries_indexed
    AFTER INSERT ON plugin_transcript_entries BEGIN
      INSERT INTO plugin_transcript_fts (rowid, text) VALUES (new.rowid, new.text);
    END
  `;
});

/**
 * Makes room for tool calls, tool results and Background Turns' entries.
 * sqlite cannot relax `NOT NULL` or a `CHECK`, so the table is rebuilt; each
 * row keeps its rowid, the FTS index's key, and its seq, so `#<seq>` citations
 * stay valid. A table that already has `session_id` is left alone.
 */
const widenEntries = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  const widened = yield* sql`
    SELECT 1 FROM pragma_table_info('plugin_transcript_entries') WHERE name = 'session_id'
  `;

  if (widened.length > 0) {
    return;
  }

  yield* sql`DROP TABLE IF EXISTS plugin_transcript_entries_new`;
  yield* sql`
    CREATE TABLE plugin_transcript_entries_new (
      agent_id TEXT NOT NULL,
      seq INTEGER NOT NULL CHECK (seq >= 1),
      conversation_id TEXT,
      session_id TEXT,
      kind TEXT NOT NULL CHECK (kind IN (
        'message', 'reply', 'task',
        'tool_call', 'tool_result', 'background_prompt', 'background_text'
      )),
      author TEXT NOT NULL,
      text TEXT NOT NULL,
      tool TEXT,
      call_id TEXT,
      is_error INTEGER NOT NULL DEFAULT 0 CHECK (is_error IN (0, 1)),
      at INTEGER NOT NULL,
      PRIMARY KEY (agent_id, seq),
      CHECK ((kind IN ('tool_call', 'tool_result')) = (tool IS NOT NULL AND call_id IS NOT NULL)),
      CHECK (is_error = 0 OR kind = 'tool_result'),
      CHECK (conversation_id IS NOT NULL OR session_id IS NOT NULL)
    )
  `;
  yield* sql`
    INSERT INTO plugin_transcript_entries_new
      (rowid, agent_id, seq, conversation_id, kind, author, text, at)
    SELECT rowid, agent_id, seq, conversation_id, kind, author, text, at
    FROM plugin_transcript_entries
  `;
  // Dropping the table drops its insert trigger too.
  yield* sql`DROP TABLE plugin_transcript_entries`;
  yield* sql`ALTER TABLE plugin_transcript_entries_new RENAME TO plugin_transcript_entries`;
  yield* sql`
    CREATE INDEX plugin_transcript_entries_by_call
    ON plugin_transcript_entries (agent_id, call_id) WHERE call_id IS NOT NULL
  `;
  yield* indexNewEntries;
  yield* sql`INSERT INTO plugin_transcript_fts (plugin_transcript_fts) VALUES ('rebuild')`;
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
      yield* indexNewEntries;
    }),
  },
  {
    id: 2,
    name: "widen_entries",
    run: widenEntries,
  },
];
