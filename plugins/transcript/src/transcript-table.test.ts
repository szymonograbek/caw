import { describe, expect, it } from "@effect/vitest";
import { Array, Effect } from "effect";
import { SqlClient } from "effect/sql";
import { sqlite } from "./testing/transcript-plugin-fixture.ts";
import { transcriptMigrations } from "./transcript-table.ts";

const migrate = Effect.forEach(transcriptMigrations, (migration) => migration.run);

/** Runs migration `id` alone. */
const runMigration = (id: number) =>
  Array.findFirst(transcriptMigrations, (migration) => migration.id === id).pipe(
    Effect.fromOption,
    Effect.orDie,
    Effect.flatMap((migration) => migration.run),
  );

describe("transcript migrations", () => {
  it.effect("run on a sqlite with FTS5, twice, and index each new entry", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;

      yield* migrate;
      yield* migrate;
      yield* sql`
        INSERT INTO plugin_transcript_entries
          (agent_id, seq, conversation_id, kind, author, text, at)
        VALUES ('agent-a', 1, 'room', 'message', 'Ada', 'kestrel hosts staging', 0)
      `;

      const fts5 = yield* sql`SELECT sqlite_compileoption_used('ENABLE_FTS5') AS enabled`;

      const matched = yield* sql`
        SELECT rowid FROM plugin_transcript_fts WHERE plugin_transcript_fts MATCH 'host'
      `;

      expect(fts5).toEqual([{ enabled: 1 }]);
      expect(matched).toEqual([{ rowid: 1 }]);
    }).pipe(Effect.provide(sqlite)),
  );

  it.effect("widen_entries keeps every row's rowid and seq, and the index finds them", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;

      yield* runMigration(1);
      yield* sql`
        INSERT INTO plugin_transcript_entries
          (rowid, agent_id, seq, conversation_id, kind, author, text, at)
        VALUES
          (3, 'agent-a', 1, 'room', 'message', 'Ada', 'kestrel hosts staging', 0),
          (9, 'agent-a', 2, 'room', 'reply', 'agent', 'Noted, kestrel it is', 1)
      `;
      yield* runMigration(2);
      yield* runMigration(2);

      const rows =
        yield* sql`SELECT rowid, seq, kind FROM plugin_transcript_entries ORDER BY rowid`;

      const matched = yield* sql`
        SELECT rowid FROM plugin_transcript_fts WHERE plugin_transcript_fts MATCH 'kestrel'
        ORDER BY rowid
      `;

      yield* sql`
        INSERT INTO plugin_transcript_entries
          (agent_id, seq, session_id, kind, author, text, tool, call_id, is_error, at)
        VALUES ('agent-a', 3, 's1', 'tool_result', 'tool', 'kestrel is down', 'Bash', 'c1', 1, 2)
      `;

      const unknownKind = yield* Effect.flip(sql`
        INSERT INTO plugin_transcript_entries (agent_id, seq, conversation_id, kind, author, text, at)
        VALUES ('agent-a', 4, 'room', 'thought', 'agent', 'hmm', 3)
      `);

      const toolWithoutCall = yield* Effect.flip(sql`
        INSERT INTO plugin_transcript_entries (agent_id, seq, session_id, kind, author, text, at)
        VALUES ('agent-a', 4, 's1', 'tool_call', 'agent', '{}', 3)
      `);

      const nowhere = yield* Effect.flip(sql`
        INSERT INTO plugin_transcript_entries (agent_id, seq, kind, author, text, at)
        VALUES ('agent-a', 4, 'background_text', 'agent', 'lost', 3)
      `);

      const indexed = yield* sql`
        SELECT count(*) AS n FROM plugin_transcript_fts WHERE plugin_transcript_fts MATCH 'kestrel'
      `;

      expect(rows).toEqual([
        { rowid: 3, seq: 1, kind: "message" },
        { rowid: 9, seq: 2, kind: "reply" },
      ]);
      expect(matched).toEqual([{ rowid: 3 }, { rowid: 9 }]);
      expect(indexed).toEqual([{ n: 3 }]);
      expect([unknownKind, toolWithoutCall, nowhere].map((error) => error._tag)).toEqual([
        "SqlError",
        "SqlError",
        "SqlError",
      ]);
    }).pipe(Effect.provide(sqlite)),
  );
});
