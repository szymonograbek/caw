import * as Migrator from "@effect/sql-sqlite-bun/SqliteMigrator";
import { SqliteClient } from "@effect/sql-sqlite-bun";
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { memoryMigrations } from "./memories-table.ts";

/** Runs the given migrations the way core runs a Plugin's: recorded, each at most once. */
const migrate = (migrations: typeof memoryMigrations) =>
  Migrator.run({
    loader: Effect.succeed(
      migrations.map(
        (migration) => [migration.id, migration.name, Effect.succeed(migration.run)] as const,
      ),
    ),
    table: "plugin_memory_migrations",
  });

const sqlite = SqliteClient.layer({ filename: ":memory:" });

const rows = Effect.flatMap(
  SqlClient.SqlClient,
  (sql) => sql`SELECT id, scope, agent_id, title FROM plugin_memory_memories ORDER BY id`,
);

describe("memory migrations", () => {
  it.effect("moves conversation-scoped Memories to the Agent with the same id, once", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* sql`PRAGMA foreign_keys = ON`;

      yield* migrate(memoryMigrations.filter((migration) => migration.id === 1));
      yield* sql`
        INSERT INTO plugin_memory_memories
          (scope, conversation_id, title, body, pinned, created_at, last_used_at)
        VALUES
          ('conversation', 'room-x', 'Editor', 'helix', 1, 0, 0),
          ('global', NULL, 'Name', 'Sam', 0, 0, 0)
      `;

      const applied = yield* migrate(memoryMigrations);
      const migrated = yield* rows;
      const reapplied = yield* migrate(memoryMigrations);

      expect(applied).toEqual([
        [2, "scope_to_agent"],
        [3, "add_updated_at"],
      ]);
      expect(migrated).toEqual([
        { id: 1, scope: "agent", agent_id: "room-x", title: "Editor" },
        { id: 2, scope: "global", agent_id: null, title: "Name" },
      ]);
      expect(reapplied).toEqual([]);
      expect(yield* rows).toEqual(migrated);
    }).pipe(Effect.provide(sqlite)),
  );

  it.effect("dates existing Memories as updated when they were created", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;

      yield* migrate(memoryMigrations.filter((migration) => migration.id < 3));
      yield* sql`
        INSERT INTO plugin_memory_memories
          (scope, agent_id, title, body, pinned, created_at, last_used_at)
        VALUES ('agent', 'room-x', 'Editor', 'helix', 0, 1000, 5000)
      `;

      const applied = yield* migrate(memoryMigrations);

      const dated =
        yield* sql`SELECT created_at, updated_at, last_used_at FROM plugin_memory_memories`;

      expect(applied).toEqual([[3, "add_updated_at"]]);
      expect(dated).toEqual([{ created_at: 1000, updated_at: 1000, last_used_at: 5000 }]);
    }).pipe(Effect.provide(sqlite)),
  );

  it.effect("keeps a scope and its Agent consistent", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* migrate(memoryMigrations);

      const agentWithoutId = yield* Effect.flip(sql`
        INSERT INTO plugin_memory_memories
          (scope, agent_id, title, body, pinned, created_at, last_used_at)
        VALUES ('agent', NULL, 't', 'b', 0, 0, 0)
      `);

      expect(agentWithoutId._tag).toBe("SqlError");
    }).pipe(Effect.provide(sqlite)),
  );
});
