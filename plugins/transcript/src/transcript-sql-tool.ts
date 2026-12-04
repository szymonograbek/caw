import { Effect, Schema } from "effect";
import { makeTool, ToolError } from "@gloaming/caw-plugin-sdk/tool";
import { formatRows } from "./sql-result.ts";
import { columnList, ftsColumns } from "./sql-views.ts";
import { sqlCaps, sqlTimeout, TranscriptSql } from "./transcript-sql.ts";

const thousands = (count: number) => count.toLocaleString("en-US");

export const transcriptSqlDescription = [
  "Query your Transcript with one read-only SQLite SELECT, for what transcript_search and transcript_read cannot answer: counts, filters by kind, tool or time, what you did in a background task, a tool call joined to its result.",
  `Two views hold only your entries. entries, one row per entry: ${columnList}. entries_fts has the same columns plus ${ftsColumns.join(" and ")}, for full-text search: SELECT seq, text FROM entries_fts WHERE fts MATCH 'deploy*' ORDER BY rank LIMIT 10. MATCH takes FTS5 syntax: "exact phrase", a OR b, prefix*, NEAR(a b, 5).`,
  "kind is message (a person), reply (you), task (a Schedule or Trigger prompt), tool_call, tool_result, background_prompt or background_text. A tool_call and its tool_result share call_id, and is_error is 1 for a failed result. A background task's entries have no conversation_id and share one session_id. excerpt(text, term) returns about 200 characters around the term.",
  `One statement, stopped after ${sqlTimeout}. At most ${sqlCaps.rows} rows and ${thousands(sqlCaps.chars)} characters come back, each value cut at ${thousands(sqlCaps.cell)} characters, so add LIMIT and select only the columns you need. Read a whole entry with transcript_read.`,
].join("\n");

/** SQLite's message, and a pointer to what exists when the agent named something that does not. */
const failure = (message: string) => {
  if (message.includes("no such column")) {
    return `${message}\nentries columns: ${columnList}. entries_fts adds ${ftsColumns.join(" and ")}.`;
  }

  if (message.includes("no such table")) {
    return `${message}\nOnly the entries and entries_fts views exist.`;
  }

  return message;
};

/** transcript_sql, over the Transcript of the Agent the calling Session belongs to. */
export const transcriptSqlTool = Effect.gen(function* () {
  const transcriptSql = yield* TranscriptSql;

  return makeTool({
    name: "transcript_sql",
    description: transcriptSqlDescription,
    parameters: Schema.Struct({
      query: Schema.String.annotate({ description: "One SQLite SELECT or WITH statement" }),
    }),
    handler: ({ query }, context) =>
      transcriptSql.query(context.agentId, query).pipe(
        Effect.map((rows) => formatRows(rows, sqlCaps.chars)),
        Effect.catchTags({
          SqlRefused: ({ what }) =>
            Effect.fail(
              new ToolError({
                message: `Not allowed: ${what}. Only one SELECT over the entries and entries_fts views can run.`,
              }),
            ),
          SqlFailed: ({ message }) => Effect.fail(new ToolError({ message: failure(message) })),
          SqlTimedOut: () =>
            Effect.fail(
              new ToolError({
                message: `The query ran for ${sqlTimeout} and was stopped. Filter on seq or at first, add LIMIT, or join fewer copies of entries.`,
              }),
            ),
        }),
      ),
  });
});
