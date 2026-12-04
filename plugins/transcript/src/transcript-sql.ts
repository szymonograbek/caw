import * as NodePath from "node:path";
import { SqliteClient } from "@effect/sql-sqlite-bun";
import {
  Config,
  Duration,
  Context,
  Effect,
  FileSystem,
  Layer,
  Match,
  Schema,
  Semaphore,
  Stream,
} from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import type { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { PluginContext } from "@gloaming/caw-plugin-sdk/plugin";
import { authorize, transcriptPolicy } from "./sql-authorizer.ts";
import type { SqlRows } from "./sql-protocol.ts";
import { SqlAnswer, SqlRequest } from "./sql-protocol.ts";
import { runnerSource } from "./sql-runner.ts";
import { viewStatements } from "./sql-views.ts";

/** The caps on one query's answer, which the tool's description states. */
export const sqlCaps = { rows: 200, chars: 24_000, cell: 1000 } as const;

/** A query still running after this is killed. */
export const sqlTimeout = "10 seconds";

/** Queries that may run at once; each is a process. */
const concurrentQueries = 2;

/** The statement touched something outside the two views, or was not a SELECT. */
export class SqlRefused extends Schema.TaggedError<SqlRefused, { readonly brand: unique symbol }>()(
  "SqlRefused",
  { what: Schema.String },
) {}

/** SQLite rejected or could not finish the statement; `message` is its own. */
export class SqlFailed extends Schema.TaggedError<SqlFailed, { readonly brand: unique symbol }>()(
  "SqlFailed",
  { message: Schema.String },
) {}

export class SqlTimedOut extends Schema.TaggedError<
  SqlTimedOut,
  { readonly brand: unique symbol }
>()("SqlTimedOut", {}) {}

const failed = (message: string) => new SqlFailed({ message });

const encodeRequest = Schema.encodeSync(Schema.fromJsonString(SqlRequest));

const decodeAnswer = Schema.decodeEffect(Schema.fromJsonString(SqlAnswer));

/**
 * Writes the query process's script to `file` when its content differs,
 * through a temporary file renamed into place, so a crash never leaves a
 * half-written script behind.
 */
const writeRunner = Effect.fn("TranscriptSql.writeRunner")(function* (file: string) {
  const fs = yield* FileSystem.FileSystem;
  const source = runnerSource(authorize);
  const current = yield* fs.readFileString(file).pipe(Effect.orElseSucceed(() => ""));

  if (current === source) {
    return;
  }

  const partial = `${file}.partial`;

  yield* fs.makeDirectory(NodePath.dirname(file), { recursive: true });
  yield* fs.writeFileString(partial, source);
  yield* fs.rename(partial, file);
});

/**
 * Runs an agent's read-only SQL over its own Transcript. Each query runs in a
 * child process that is killed at the timeout, because a runaway statement
 * cannot be stopped inside the daemon.
 */
export class TranscriptSql extends Context.Service<
  TranscriptSql,
  {
    /** Runs one SELECT over `agent`'s `entries` and `entries_fts` views. */
    readonly query: (
      agent: AgentId,
      sql: string,
    ) => Effect.Effect<SqlRows, SqlRefused | SqlFailed | SqlTimedOut>;
  }
>()("@caw/plugin-transcript/TranscriptSql") {
  static readonly layer = Layer.effect(
    TranscriptSql,
    Effect.gen(function* () {
      const client = yield* SqliteClient.SqliteClient;
      const context = yield* PluginContext;
      const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
      const runner = NodePath.join(context.dataDir, "sql-runner.js");
      const permits = yield* Semaphore.make(concurrentQueries);
      const path = yield* Config.String("PATH").pipe(Config.withDefault(""), Effect.orDie);

      yield* writeRunner(runner).pipe(Effect.orDie);

      const run = (request: SqlRequest) =>
        Effect.scoped(
          Effect.gen(function* () {
            // SAFETY: agent-written SQL runs in node:sqlite in this child, not through Drizzle:
            // only node:sqlite has an authorizer, and only a process can be killed mid-statement.
            const handle = yield* spawner.spawn(
              ChildProcess.make(process.execPath, [runner], {
                stdin: Stream.make(new TextEncoder().encode(encodeRequest(request))),
                // The compiled `caw` binary acts as `bun` with BUN_BE_BUN; plain bun ignores it.
                env: { PATH: path, BUN_BE_BUN: "1" },
                killSignal: "SIGKILL",
              }),
            );

            const [stdout, stderr] = yield* Effect.all(
              [
                Stream.mkString(Stream.decodeText(handle.stdout)),
                Stream.mkString(Stream.decodeText(handle.stderr)),
              ],
              { concurrency: 2 },
            );

            return yield* decodeAnswer(stdout).pipe(
              Effect.mapError(() =>
                failed(`The query process gave no answer. ${stderr.trim()}`.trim()),
              ),
            );
          }),
        ).pipe(
          Effect.catchTag("PlatformError", (error) =>
            Effect.fail(failed(`The query process could not run: ${error.message}`)),
          ),
        );

      const query = Effect.fn("TranscriptSql.query")(function* (agent: AgentId, sql: string) {
        const answer = yield* run({
          dbPath: client.config.filename,
          setup: viewStatements(agent),
          policy: transcriptPolicy,
          sql,
          maxRows: sqlCaps.rows,
          maxChars: sqlCaps.chars,
          maxCell: sqlCaps.cell,
          deadlineMs: Duration.toMillis(
            Duration.sum(Duration.fromInputUnsafe(sqlTimeout), Duration.seconds(1)),
          ),
        }).pipe(
          Effect.timeoutOrElse({
            duration: sqlTimeout,
            orElse: () => Effect.fail(new SqlTimedOut()),
          }),
          permits.withPermits(1),
        );

        return yield* Match.value(answer).pipe(
          Match.discriminatorsExhaustive("outcome")({
            rows: ({ columns, rows, stop }) => Effect.succeed<SqlRows>({ columns, rows, stop }),
            denied: ({ what }) => Effect.fail(new SqlRefused({ what })),
            failed: ({ message }) => Effect.fail(failed(message)),
          }),
        );
      });

      return { query };
    }),
  );
}
