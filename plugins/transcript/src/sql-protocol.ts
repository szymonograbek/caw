import { Schema } from "effect";
import { AuthorizerPolicy } from "./sql-authorizer.ts";

/** What the daemon sends the query process on stdin, as JSON. */
export const SqlRequest = Schema.Struct({
  dbPath: Schema.String,
  /** Run before the authorizer is set: the temp views. */
  setup: Schema.Array(Schema.String),
  policy: AuthorizerPolicy,
  sql: Schema.String,
  maxRows: Schema.Int,
  /** Reading stops once the rows' text passes this many characters; the daemon cuts exactly. */
  maxChars: Schema.Int,
  maxCell: Schema.Int,
  /**
   * The query process exits on its own this long after it starts, even while
   * SQLite is stepping, so it never outlives a daemon that died before killing it.
   */
  deadlineMs: Schema.Int,
});

export type SqlRequest = typeof SqlRequest.Type;

/** A value in a result row. Blobs arrive as `<blob N bytes>`, long text cut. */
const Cell = Schema.Union([Schema.String, Schema.Finite, Schema.Null]);

export type Cell = typeof Cell.Type;

export const Row = Schema.Array(Cell);

/** A query's rows, read until the statement ended or a cap was reached. */
export const SqlRows = Schema.Struct({
  columns: Schema.Array(Schema.String),
  rows: Schema.Array(Row),
  stop: Schema.Literals(["end", "rows", "chars"]),
});

export type SqlRows = typeof SqlRows.Type;

/**
 * What the query process writes to stdout, as JSON. It has no Schema to build
 * tagged values with, so the cases are told apart by `outcome`.
 */
export const SqlAnswer = Schema.Union([
  Schema.Struct({ outcome: Schema.Literal("rows"), ...SqlRows.fields }),
  Schema.Struct({ outcome: Schema.Literal("denied"), what: Schema.String }),
  Schema.Struct({ outcome: Schema.Literal("failed"), message: Schema.String }),
]);

export type SqlAnswer = typeof SqlAnswer.Type;
