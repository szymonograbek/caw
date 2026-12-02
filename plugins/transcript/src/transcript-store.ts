import { and, asc, eq, gte, sql } from "drizzle-orm";
import * as SqliteDrizzle from "drizzle-orm/effect-sqlite-bun";
import { Array, Clock, Context, DateTime, Effect, Layer } from "effect";
import type { AgentId, ConversationId } from "@gloaming/caw-plugin-sdk/ids";
import type { EntryKind, TranscriptLine, TranscriptStart } from "./transcript-entry.ts";
import { TranscriptSeq } from "./transcript-entry.ts";
import { entriesIndex, entriesTable } from "./transcript-table.ts";

/** Something said in one of the Agent's Conversations, before it gets its seq and time. */
export interface EntryDraft {
  readonly agentId: AgentId;
  readonly conversationId: ConversationId;
  readonly kind: EntryKind;
  readonly author: string;
  readonly text: string;
}

const toLine = (row: {
  seq: number;
  author: string;
  text: string;
  at: number;
}): TranscriptLine => ({
  seq: TranscriptSeq.make(row.seq),
  author: row.author,
  text: row.text,
  at: DateTime.makeUnsafe(row.at),
});

/** Tokens of context `snippet()` keeps around the matched terms (FTS5 allows at most 64). */
const snippetTokens = 32;

/** Each Agent's Transcript in the core database. Reads see only the given Agent's entries. */
export class TranscriptStore extends Context.Service<
  TranscriptStore,
  {
    /** Appends at the end of the Agent's Transcript, numbered right after its last entry. */
    readonly append: (draft: EntryDraft) => Effect.Effect<void>;
    /** The best matches for an FTS5 MATCH expression, best first, each text cut to a snippet. */
    readonly search: (
      agent: AgentId,
      match: string,
      limit: number,
    ) => Effect.Effect<ReadonlyArray<TranscriptLine>>;
    /** Up to `count` entries from `from` on, in order, with full text. */
    readonly read: (
      agent: AgentId,
      from: TranscriptStart,
      count: number,
    ) => Effect.Effect<ReadonlyArray<TranscriptLine>>;
  }
>()("@caw/plugin-transcript/TranscriptStore") {
  static readonly layer = Layer.effect(
    TranscriptStore,
    Effect.gen(function* () {
      const db = yield* SqliteDrizzle.makeWithDefaults();

      const append = Effect.fn("TranscriptStore.append")(function* (draft: EntryDraft) {
        const at = yield* Clock.currentTimeMillis;

        // One statement, so the next seq is read and taken atomically.
        yield* db
          .insert(entriesTable)
          .values({
            ...draft,
            seq: sql`(SELECT COALESCE(MAX(${entriesTable.seq}), 0) + 1 FROM ${entriesTable} WHERE ${entriesTable.agentId} = ${draft.agentId})`,
            at,
          })
          .pipe(Effect.orDie);
      });

      const search = Effect.fn("TranscriptStore.search")(
        (agent: AgentId, match: string, limit: number) =>
          db
            .select({
              seq: entriesTable.seq,
              author: entriesTable.author,
              text: sql<string>`snippet(${entriesIndex}, 0, '', '', '…', ${sql.raw(String(snippetTokens))})`,
              at: entriesTable.at,
            })
            .from(entriesIndex)
            .innerJoin(entriesTable, sql`${entriesTable}.rowid = ${entriesIndex.rowid}`)
            .where(and(sql`${entriesIndex} MATCH ${match}`, eq(entriesTable.agentId, agent)))
            .orderBy(sql`bm25(${entriesIndex})`, asc(entriesTable.seq))
            .limit(limit)
            .pipe(Effect.orDie, Effect.map(Array.map(toLine))),
      );

      const read = Effect.fn("TranscriptStore.read")(
        (agent: AgentId, from: TranscriptStart, count: number) =>
          db
            .select({
              seq: entriesTable.seq,
              author: entriesTable.author,
              text: entriesTable.text,
              at: entriesTable.at,
            })
            .from(entriesTable)
            .where(
              and(
                eq(entriesTable.agentId, agent),
                DateTime.isDateTime(from)
                  ? gte(entriesTable.at, DateTime.toEpochMillis(from))
                  : gte(entriesTable.seq, from),
              ),
            )
            .orderBy(asc(entriesTable.seq))
            .limit(count)
            .pipe(Effect.orDie, Effect.map(Array.map(toLine))),
      );

      return { append, search, read };
    }),
  );
}
