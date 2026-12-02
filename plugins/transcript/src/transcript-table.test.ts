import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { sqlite } from "./testing/transcript-plugin-fixture.ts";
import { transcriptMigrations } from "./transcript-table.ts";

const migrate = Effect.forEach(transcriptMigrations, (migration) => migration.run);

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
});
