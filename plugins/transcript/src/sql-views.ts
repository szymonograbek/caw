import type { AgentId } from "@gloaming/caw-plugin-sdk/ids";

/**
 * The columns of the `entries` view, in order. `expression` reads them from
 * `plugin_transcript_entries` under the alias it is given. The transcript_sql
 * description lists these names, so a column added here is documented too.
 */
const entryColumns = [
  { name: "seq", note: "", expression: (t: string) => `${t}.seq` },
  {
    name: "time",
    note: "UTC ISO 8601",
    expression: (t: string) => `strftime('%Y-%m-%dT%H:%M:%SZ', ${t}.at / 1000, 'unixepoch')`,
  },
  { name: "at", note: "epoch ms", expression: (t: string) => `${t}.at` },
  { name: "kind", note: "", expression: (t: string) => `${t}.kind` },
  { name: "author", note: "", expression: (t: string) => `${t}.author` },
  { name: "text", note: "", expression: (t: string) => `${t}.text` },
  { name: "tool", note: "", expression: (t: string) => `${t}.tool` },
  { name: "call_id", note: "", expression: (t: string) => `${t}.call_id` },
  { name: "is_error", note: "", expression: (t: string) => `${t}.is_error` },
  { name: "session_id", note: "", expression: (t: string) => `${t}.session_id` },
  { name: "conversation_id", note: "", expression: (t: string) => `${t}.conversation_id` },
] as const;

/** `seq, time (UTC ISO 8601), at (epoch ms), …`, as the tool's description and errors list them. */
export const columnList = entryColumns
  .map((column) => (column.note === "" ? column.name : `${column.name} (${column.note})`))
  .join(", ");

/** The columns `entries_fts` adds to those of `entries`. */
export const ftsColumns = ["fts", "rank"] as const;

/** The two views an agent's query can read; each holds only the calling Agent's entries. */
export const viewNames = ["entries", "entries_fts"] as const;

/** A SQL string literal, quotes doubled. */
const literal = (value: string) => `'${value.replaceAll("'", "''")}'`;

const selectList = (alias: string) =>
  entryColumns.map((column) => `${column.expression(alias)} AS ${column.name}`).join(", ");

/**
 * The statements that create `entries` and `entries_fts` for `agent` in the
 * temp schema. `entries_fts` is the only way to the FTS5 index: it joins each
 * match to the Agent's own rows, so a MATCH returns only the Agent's entries.
 * `rank` is bm25 over the whole index, so other Agents' text shifts its values.
 */
export const viewStatements = (agent: AgentId): ReadonlyArray<string> => [
  `CREATE TEMP VIEW entries AS SELECT ${selectList("e")}
    FROM main.plugin_transcript_entries e WHERE e.agent_id = ${literal(agent)}`,
  `CREATE TEMP VIEW entries_fts AS SELECT ${selectList("e")}, f.text AS fts, f.rank AS rank
    FROM main.plugin_transcript_fts f
    JOIN main.plugin_transcript_entries e ON e.rowid = f.rowid
    WHERE e.agent_id = ${literal(agent)}`,
];
