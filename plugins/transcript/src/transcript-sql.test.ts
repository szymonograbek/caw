import { describe, expect, it } from "@effect/vitest";
import { Effect, Fiber } from "effect";
import { SqlClient } from "effect/sql";
import { TestClock } from "effect/testing";
import { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import {
  agentA,
  agentB,
  backgroundSessionOpened,
  conversationOf,
  fileSqlite,
  harnessReported,
  inBackground,
  replied,
  said,
  startPlugin,
  toolCalled,
  toolReturned,
} from "./testing/transcript-plugin-fixture.ts";
import { HarnessEvent } from "@gloaming/caw-plugin-sdk/harness";
import { transcriptSqlDescription } from "./transcript-sql-tool.ts";
import { CawEvent } from "@gloaming/caw-plugin-sdk/events";
import { SessionId } from "@gloaming/caw-plugin-sdk/ids";

const room = conversationOf(agentA, "room");
const elsewhere = conversationOf(agentB, "b-room");
const quoted = AgentId.make("agent'c");
const quotedRoom = conversationOf(quoted, "c-room");

/** What transcript_sql answers for a query with `columns` and no rows. */
const columnsLine = (columns: ReadonlyArray<string>) =>
  `columns: [${columns.map((column) => `"${column}"`).join(",")}]\nNo rows.`;

/** Starts the plugin over a file database with a few entries for agents A, B and agent'c. */
const seeded = Effect.gen(function* () {
  const plugin = yield* startPlugin([room, elsewhere, quotedRoom]);
  const sql = yield* SqlClient.SqlClient;

  yield* sql`CREATE TABLE plugin_secrets (token TEXT)`;
  yield* sql`INSERT INTO plugin_secrets VALUES ('discord-token-xyz')`;
  yield* plugin.publish(
    said(room, "Ada", "Please deploy the billing service on Friday"),
    replied(room, "Deploying on Friday."),
    said(elsewhere, "Bob", "The vault code is 4417"),
    said(quotedRoom, "Cy", "quoted agent entry"),
    backgroundSessionOpened("bg-1", agentA),
    CawEvent.BackgroundTurnStarted({
      sessionId: SessionId.make("bg-1"),
      agentId: agentA,
      prompt: "Tidy your Memories",
    }),
    toolCalled("bg-1", "call-1", "Bash", "ls"),
    toolReturned("bg-1", "call-1", "notes.md", false),
    toolCalled("bg-1", "call-2", "Bash", "cat missing"),
    toolReturned("bg-1", "call-2", "No such file", true),
    harnessReported("bg-1", HarnessEvent.Text({ text: "Done tidying." })),
  );
  yield* plugin.recorded(agentA, 8);
  yield* plugin.recorded(agentB, 1);
  yield* plugin.recorded(quoted, 1);

  const query = (statement: string, agent: AgentId = agentA) =>
    plugin.call(inBackground(agent))("transcript_sql", { query: statement });

  const refusal = (statement: string) =>
    Effect.flip(query(statement)).pipe(Effect.map((error) => error.message));

  return { ...plugin, query, refusal };
});

describe("transcript_sql", () => {
  it.effect("answers a SELECT over the Agent's own entries", () =>
    Effect.gen(function* () {
      const { query } = yield* seeded;

      expect(yield* query("SELECT seq, kind, author, text FROM entries ORDER BY seq LIMIT 3")).toBe(
        [
          'columns: ["seq","kind","author","text"]',
          '[1,"message","Ada","Please deploy the billing service on Friday"]',
          '[2,"reply","agent","Deploying on Friday."]',
          '[3,"background_prompt","background","Tidy your Memories"]',
          "3 rows.",
        ].join("\n"),
      );
      expect(
        yield* query(
          "SELECT c.tool, c.text, r.text, r.is_error FROM entries c JOIN entries r ON r.call_id = c.call_id AND r.kind = 'tool_result' WHERE c.kind = 'tool_call' ORDER BY c.seq",
        ),
      ).toBe(
        [
          'columns: ["tool","text","text","is_error"]',
          '["Bash","{\\"input\\":\\"ls\\"}","notes.md",0]',
          '["Bash","{\\"input\\":\\"cat missing\\"}","No such file",1]',
          "2 rows.",
        ].join("\n"),
      );
    }).pipe(Effect.provide(fileSqlite)),
  );

  it.effect("keeps each Agent to its own entries, an id with a quote too", () =>
    Effect.gen(function* () {
      const { query } = yield* seeded;
      const count = "SELECT count(*) AS n FROM entries";
      const vault = "SELECT count(*) AS n FROM entries_fts WHERE fts MATCH 'vault'";

      expect(yield* query(count)).toContain("\n[8]\n");
      expect(yield* query(count, agentB)).toContain("\n[1]\n");
      expect(yield* query(count, quoted)).toContain("\n[1]\n");
      expect(yield* query(vault)).toContain("\n[0]\n");
      expect(yield* query(vault, agentB)).toContain("\n[1]\n");
    }).pipe(Effect.provide(fileSqlite)),
  );

  it.effect("has exactly the columns its description names", () =>
    Effect.gen(function* () {
      const { query } = yield* seeded;

      const listed =
        /entries, one row per entry: ([^.]+)\./.exec(transcriptSqlDescription)?.[1] ?? "";

      const added = /plus (\w+) and (\w+), for full-text search/.exec(transcriptSqlDescription);

      const names = listed.split(", ").map((column) => column.replace(/ \(.*\)$/, ""));
      expect(names).toHaveLength(11);
      expect(yield* query("SELECT * FROM entries LIMIT 0")).toBe(columnsLine(names));
      expect(yield* query("SELECT * FROM entries_fts LIMIT 0")).toBe(
        columnsLine([...names, added?.[1] ?? "", added?.[2] ?? ""]),
      );
    }).pipe(Effect.provide(fileSqlite)),
  );

  it.effect("searches full text through entries_fts, best rank first, with excerpt()", () =>
    Effect.gen(function* () {
      const { query } = yield* seeded;

      expect(
        yield* query(
          "SELECT seq, excerpt(text, 'friday') FROM entries_fts WHERE fts MATCH 'deploy*' ORDER BY rank LIMIT 10",
        ),
      ).toBe(
        [
          'columns: ["seq","excerpt(text, \'friday\')"]',
          '[2,"Deploying on Friday."]',
          '[1,"Please deploy the billing service on Friday"]',
          "2 rows.",
        ].join("\n"),
      );
    }).pipe(Effect.provide(fileSqlite)),
  );

  it.effect("refuses everything but one SELECT over the two views", () =>
    Effect.gen(function* () {
      const { refusal } = yield* seeded;

      for (const [sql, what] of [
        ["SELECT count(*) FROM plugin_transcript_entries", "plugin_transcript_entries"],
        ["SELECT * FROM main.plugin_transcript_entries", "plugin_transcript_entries"],
        [
          "WITH entries AS (SELECT * FROM plugin_transcript_entries) SELECT count(*) FROM entries",
          "plugin_transcript_entries",
        ],
        ["SELECT token FROM plugin_secrets", "plugin_secrets"],
        ["SELECT count(*) FROM plugin_secrets", "plugin_secrets"],
        ["SELECT name FROM sqlite_master", "sqlite_master"],
        ["SELECT * FROM pragma_table_info('plugin_secrets')", ""],
        [
          "SELECT count(*) FROM plugin_transcript_fts WHERE plugin_transcript_fts MATCH 'vault'",
          "plugin_transcript_fts",
        ],
        ["SELECT * FROM plugin_transcript_fts_data", "plugin_transcript_fts_data"],
        ["DELETE FROM plugin_secrets", "a statement other than SELECT"],
        ["INSERT INTO plugin_secrets VALUES ('x')", "a statement other than SELECT"],
        ["DROP TABLE plugin_secrets", "a statement other than SELECT"],
        ["CREATE TEMP TABLE x AS SELECT 1", "a statement other than SELECT"],
        ["ATTACH DATABASE '/tmp/x.db' AS x", "a statement other than SELECT"],
        ["PRAGMA query_only = OFF", "a statement other than SELECT"],
        ["BEGIN", "a statement other than SELECT"],
      ] as const) {
        expect([sql, yield* refusal(sql)]).toEqual([sql, expect.stringContaining("Not allowed")]);
        expect([sql, yield* refusal(sql)]).toEqual([sql, expect.stringContaining(what)]);
      }

      expect(yield* refusal("SELECT 1; DROP TABLE plugin_secrets")).toBe(
        "Run one statement per call.",
      );
      expect(yield* refusal("VACUUM INTO '/tmp/leak.db'")).toBe(
        "cannot VACUUM from within a transaction",
      );
      expect(yield* refusal("DELETE FROM entries")).toBe(
        "cannot modify entries because it is a view",
      );
      expect(yield* refusal("SELECT load_extension('/tmp/x.dylib')")).toContain("load_extension");
    }).pipe(Effect.provide(fileSqlite)),
  );

  it.effect("passes SQLite's errors on, with the columns when one is unknown", () =>
    Effect.gen(function* () {
      const { refusal, query } = yield* seeded;

      expect(yield* refusal("SELECT nope FROM entries")).toBe(
        [
          "no such column: nope",
          "entries columns: seq, time (UTC ISO 8601), at (epoch ms), kind, author, text, tool, call_id, is_error, session_id, conversation_id. entries_fts adds fts and rank.",
        ].join("\n"),
      );
      expect(yield* refusal("SELECT * FROM hits")).toContain(
        "Only the entries and entries_fts views exist.",
      );
      expect(
        yield* refusal("SELECT count(*) FROM entries_fts WHERE fts MATCH 'AND AND ('"),
      ).toContain("fts5: syntax error");
      expect(yield* query("SELECT 1 AS ok; -- done")).toBe('columns: ["ok"]\n[1]\n1 row.');
      expect(
        yield* query(
          "WITH recent AS (SELECT seq FROM entries ORDER BY seq DESC LIMIT 3) SELECT count(*) FROM (SELECT * FROM recent)",
        ),
      ).toContain("\n[3]\n");
    }).pipe(Effect.provide(fileSqlite)),
  );

  it.effect("caps rows, characters and each value", () =>
    Effect.gen(function* () {
      const { query } = yield* seeded;

      const many = yield* query(
        "WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n LIMIT 500) SELECT i FROM n",
      );

      const wide = yield* query(
        "WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n LIMIT 150) SELECT i, printf('%.900c', 'x') FROM n",
      );

      const long = yield* query("SELECT printf('%.5000c', 'y') AS big");

      const kinds = yield* query("SELECT zeroblob(4), 1.5, 42, '42', NULL");

      expect(many.split("\n")).toHaveLength(202);
      expect(many).toMatch(/\n200 rows shown, more exist: add LIMIT, OFFSET or a WHERE\.$/);
      expect(wide.length).toBeLessThan(24_000 + 200);
      expect(wide).toMatch(/\nOutput cut at 24000 characters after 2\d rows: /);
      expect(kinds.split("\n")[1]).toBe('["<blob 4 bytes>",1.5,42,"42",null]');
      expect(long).toBe(`columns: ["big"]\n["${"y".repeat(1000)}…[+4000 chars]"]\n1 row.`);
    }).pipe(Effect.provide(fileSqlite)),
  );

  it.effect("stops a runaway query at the timeout and answers the next one", () =>
    Effect.gen(function* () {
      const { query } = yield* seeded;

      const runaway = yield* Effect.forkChild(
        Effect.flip(
          query(
            "WITH RECURSIVE r(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM r) SELECT count(*) FROM r",
          ),
        ),
      );

      yield* TestClock.withLive(Effect.sleep("300 millis"));
      yield* TestClock.adjust("10 seconds");

      expect((yield* Fiber.join(runaway)).message).toBe(
        "The query ran for 10 seconds and was stopped. Filter on seq or at first, add LIMIT, or join fewer copies of entries.",
      );
      expect(yield* query("SELECT count(*) FROM entries")).toContain("\n[8]\n");
    }).pipe(Effect.provide(fileSqlite)),
  );
});
