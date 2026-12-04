import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import type { Migration } from "@gloaming/caw-plugin-sdk/plugin";

export const watchesTable = sqliteTable("plugin_executor_watches", {
  name: text("name").primaryKey(),
  program: text("program").notNull(),
  everySeconds: integer("every_seconds").notNull(),
  /** JSON; `null` before the first successful run. */
  stateJson: text("state_json").notNull(),
  /** Epoch milliseconds of the last run, successful or not. */
  lastRunAt: integer("last_run_at"),
  /** Why the last run failed; `NULL` when it succeeded. */
  lastError: text("last_error"),
  /** Epoch milliseconds. */
  createdAt: integer("created_at").notNull(),
});

export const executorMigrations: ReadonlyArray<Migration> = [
  {
    id: 1,
    name: "create_watches",
    run: Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;

      yield* sql`
        CREATE TABLE IF NOT EXISTS plugin_executor_watches (
          name TEXT PRIMARY KEY,
          program TEXT NOT NULL,
          every_seconds INTEGER NOT NULL,
          state_json TEXT NOT NULL,
          last_run_at INTEGER,
          last_error TEXT,
          created_at INTEGER NOT NULL
        )
      `;
    }),
  },
];
