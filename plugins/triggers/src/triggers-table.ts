import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";
import type { Migration } from "@gloaming/caw-plugin-sdk/plugin";
import { TriggerMode } from "./trigger.ts";

export const triggersTable = sqliteTable("plugin_triggers_triggers", {
  id: text("id").primaryKey(),
  agentId: text("agent_id").notNull(),
  conversationId: text("conversation_id").notNull(),
  eventType: text("event_type").notNull(),
  /** The `Filter` list as JSON. */
  filtersJson: text("filters_json").notNull(),
  condition: text("condition"),
  prompt: text("prompt").notNull(),
  maxPerHour: integer("max_per_hour").notNull(),
  mode: text("mode", { enum: TriggerMode.literals }).notNull(),
  /** Epoch milliseconds. */
  createdAt: integer("created_at").notNull(),
});

const firingStatuses = ["pending", "delivered", "skipped"] as const;

/**
 * One row per Trigger and Event it reacted to, so an Event read again after
 * a crash never fires a Trigger twice. Filter misses write no row.
 */
export const firingsTable = sqliteTable(
  "plugin_triggers_firings",
  {
    triggerId: text("trigger_id").notNull(),
    eventSeq: integer("event_seq").notNull(),
    status: text("status", { enum: firingStatuses }).notNull(),
    /**
     * Why it was skipped, or the condition's reason for a match. A background
     * firing stays `pending` while its Background Turn runs.
     */
    reason: text("reason"),
    /** Epoch milliseconds of the last status change. */
    at: integer("at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.triggerId, table.eventSeq] })],
);

export const triggersMigrations: ReadonlyArray<Migration> = [
  {
    id: 1,
    name: "create_triggers_and_firings",
    run: Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;

      yield* sql`
        CREATE TABLE IF NOT EXISTS plugin_triggers_triggers (
          id TEXT PRIMARY KEY,
          agent_id TEXT NOT NULL,
          conversation_id TEXT NOT NULL,
          event_type TEXT NOT NULL,
          filters_json TEXT NOT NULL,
          condition TEXT,
          prompt TEXT NOT NULL,
          max_per_hour INTEGER NOT NULL DEFAULT 10 CHECK (max_per_hour > 0),
          created_at INTEGER NOT NULL
        )
      `;
      yield* sql`
        CREATE INDEX IF NOT EXISTS plugin_triggers_triggers_event_type
        ON plugin_triggers_triggers (event_type)
      `;
      yield* sql`
        CREATE TABLE IF NOT EXISTS plugin_triggers_firings (
          trigger_id TEXT NOT NULL,
          event_seq INTEGER NOT NULL,
          status TEXT NOT NULL CHECK (status IN ('pending', 'delivered', 'skipped')),
          reason TEXT,
          at INTEGER NOT NULL,
          PRIMARY KEY (trigger_id, event_seq)
        )
      `;
      yield* sql`
        CREATE INDEX IF NOT EXISTS plugin_triggers_firings_status
        ON plugin_triggers_firings (status)
      `;
    }),
  },
  {
    id: 2,
    name: "add_trigger_mode",
    run: Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;

      yield* sql`
        ALTER TABLE plugin_triggers_triggers
        ADD COLUMN mode TEXT NOT NULL DEFAULT 'chat' CHECK (mode IN ('chat', 'background'))
      `;
    }),
  },
];
