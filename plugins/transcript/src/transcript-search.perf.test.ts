import { describe, expect, it } from "@effect/vitest";
import * as SqliteDrizzle from "drizzle-orm/effect-sqlite-bun";
import { Array, Clock, Effect } from "effect";
import { SqlClient } from "effect/sql";
import {
  agentA,
  conversationOf,
  fileSqlite,
  inConversation,
  sqlite,
  startPlugin,
} from "./testing/transcript-plugin-fixture.ts";
import { entriesTable } from "./transcript-table.ts";

/** Bench, not a unit test: it measures wall-clock time on purpose. */

const entries = 100_000;
const searches = 50;
const p95Budget = 50;
const sqlQueries = 20;
const sqlP95Budget = 150;

/** A fixed linear congruential sequence in [0, 1), so every run seeds the same Transcript. */
const sequence = (seed: number) => {
  let state = seed;

  return () => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;

    return state / 2_147_483_648;
  };
};

const vocabulary = Array.makeBy(3000, (n) => `w${n.toString(36)}x`);

/** Skewed towards the first words, as real speech is, so common words match many entries. */
const word = (next: () => number) => vocabulary[Math.floor(vocabulary.length * next() ** 2)] ?? "";

const sentence = (next: () => number, words: number) =>
  Array.makeBy(words, () => word(next)).join(" ");

const seed = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const db = yield* SqliteDrizzle.makeWithDefaults();
  const next = sequence(42);
  const conversation = conversationOf(agentA, "room");

  const rows = Array.makeBy(entries, (n) => ({
    agentId: agentA,
    seq: n + 1,
    conversationId: conversation.id,
    kind: "message" as const,
    author: "Ada",
    text: sentence(next, 8 + Math.floor(next() * 24)),
    at: n,
  }));

  yield* sql.withTransaction(
    Effect.forEach(Array.chunksOf(rows, 500), (batch) => db.insert(entriesTable).values(batch), {
      discard: true,
    }),
  );
});

const percentile = (sorted: ReadonlyArray<number>, p: number) =>
  sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)] ?? Infinity;

describe("transcript_search bench", () => {
  it.live(
    `keeps p95 under ${p95Budget} ms over ${entries} entries`,
    () =>
      Effect.gen(function* () {
        const { call } = yield* startPlugin([conversationOf(agentA, "room")]);

        yield* seed;

        const search = call(inConversation(conversationOf(agentA, "room")));
        const next = sequence(7);
        const queries = Array.makeBy(searches, () => sentence(next, 1 + Math.floor(next() * 3)));

        const timings = yield* Effect.forEach(queries, (query) =>
          Effect.gen(function* () {
            const start = yield* Clock.currentTimeNanos;
            yield* search("transcript_search", { query });
            const end = yield* Clock.currentTimeNanos;

            return Number(end - start) / 1_000_000;
          }),
        );

        const p95 = percentile(
          timings.toSorted((a, b) => a - b),
          95,
        );

        expect(yield* search("transcript_read", { from: entries, count: 1 })).toMatch(
          new RegExp(`^#${entries} `),
        );
        expect(p95, `transcript_search p95: ${p95.toFixed(2)} ms`).toBeLessThan(p95Budget);
      }).pipe(Effect.provide(sqlite)),
    120_000,
  );

  it.live(
    `keeps transcript_sql p95 under ${sqlP95Budget} ms over ${entries} entries`,
    () =>
      Effect.gen(function* () {
        const { call } = yield* startPlugin([conversationOf(agentA, "room")]);

        yield* seed;

        const tool = call(inConversation(conversationOf(agentA, "room")));
        const next = sequence(11);

        const queries = Array.makeBy(sqlQueries, (n) => {
          const term = word(next);

          return n % 2 === 0
            ? `SELECT seq, excerpt(text, '${term}') FROM entries_fts WHERE fts MATCH '${term}' ORDER BY rank LIMIT 10`
            : `SELECT count(*) FROM entries WHERE text LIKE '%${term}%'`;
        });

        const timings = yield* Effect.forEach(queries, (query) =>
          Effect.gen(function* () {
            const start = yield* Clock.currentTimeNanos;
            yield* tool("transcript_sql", { query });
            const end = yield* Clock.currentTimeNanos;

            return Number(end - start) / 1_000_000;
          }),
        );

        const p95 = percentile(
          timings.toSorted((a, b) => a - b),
          95,
        );

        expect(yield* tool("transcript_sql", { query: "SELECT count(*) FROM entries" })).toContain(
          `\n[${entries}]\n`,
        );
        expect(p95, `transcript_sql p95: ${p95.toFixed(2)} ms`).toBeLessThan(sqlP95Budget);
      }).pipe(Effect.provide(fileSqlite)),
    120_000,
  );
});
