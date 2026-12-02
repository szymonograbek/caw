import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import type { Migration } from "@gloaming/caw-plugin-sdk/plugin";

export const webMessagesTable = sqliteTable("plugin_web_messages", {
  agentId: text("agent_id").notNull(),
  seq: integer("seq").notNull(),
  role: text("role", { enum: ["person", "agent"] }).notNull(),
  text: text("text").notNull(),
  /** Epoch milliseconds. */
  at: integer("at").notNull(),
  channelMessageId: text("channel_message_id").notNull(),
});

export const webMigrations: ReadonlyArray<Migration> = [
  {
    id: 1,
    name: "create_messages",
    run: Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;

      yield* sql`
        CREATE TABLE IF NOT EXISTS plugin_web_messages (
          agent_id TEXT NOT NULL,
          seq INTEGER NOT NULL,
          role TEXT NOT NULL CHECK (role IN ('person', 'agent')),
          text TEXT NOT NULL,
          at INTEGER NOT NULL,
          channel_message_id TEXT NOT NULL UNIQUE,
          PRIMARY KEY (agent_id, seq)
        )
      `;
    }),
  },
];
