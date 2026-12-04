import { BunChildProcessSpawner, BunFileSystem, BunPath } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import * as NodePath from "node:path";
import { SqliteClient } from "@effect/sql-sqlite-bun";
import { Duration, Effect, FileSystem, Layer, Schedule, Schema, Stream } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { PluginName } from "@gloaming/caw-plugin-sdk/ids";
import { PluginContext } from "@gloaming/caw-plugin-sdk/plugin";
import { authorize, transcriptPolicy } from "./sql-authorizer.ts";
import { SqlRequest } from "./sql-protocol.ts";
import { runnerSource } from "./sql-runner.ts";
import { fileSqlite, sqlite } from "./testing/transcript-plugin-fixture.ts";
import { transcriptMigrations } from "./transcript-table.ts";
import { viewStatements } from "./sql-views.ts";
import { TranscriptSql } from "./transcript-sql.ts";

const unused = Effect.die("not used by TranscriptSql");

const spawnerLayer = BunChildProcessSpawner.layer.pipe(
  Layer.provide([BunFileSystem.layer, BunPath.layer]),
);

/** Starts TranscriptSql with `dataDir` as the Plugin's directory. */
const startIn = (dataDir: string) =>
  Layer.build(
    TranscriptSql.layer.pipe(
      Layer.provide([
        Layer.succeed(PluginContext)({
          name: PluginName.make("transcript"),
          dataDir,
          get: () => unused,
          set: () => unused,
          publishEvent: () => unused,
        }),
        spawnerLayer,
        BunFileSystem.layer,
        sqlite,
      ]),
    ),
  );

describe("the query process's script", () => {
  it.effect("is written at start, and rewritten when it differs or a write was cut short", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const dataDir = NodePath.join(yield* fs.makeTempDirectoryScoped(), "data", "transcript");
      const runner = NodePath.join(dataDir, "sql-runner.js");

      yield* startIn(dataDir);

      const first = yield* fs.readFileString(runner);

      yield* fs.writeFileString(runner, "stale");
      yield* fs.writeFileString(`${runner}.partial`, "half a scr");
      yield* startIn(dataDir);

      expect(first).toBe(runnerSource(authorize));
      expect(yield* fs.readFileString(runner)).toBe(runnerSource(authorize));
    }).pipe(Effect.provide(BunFileSystem.layer)),
  );
});

const runaway =
  "WITH RECURSIVE r(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM r) SELECT count(*) FROM r";

/**
 * Starts a parent process that starts the query process on the real runner
 * with a never-ending statement, as the daemon does, and reports both pids.
 * The query process is killed when the test ends, whatever happened.
 */
const runawayUnderParent = (deadlineMs: number) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
    const client = yield* SqliteClient.SqliteClient;
    const dir = yield* fs.makeTempDirectoryScoped();
    const runner = NodePath.join(dir, "sql-runner.js");
    const requestFile = NodePath.join(dir, "request.json");

    yield* Effect.forEach(transcriptMigrations, (migration) => migration.run);
    yield* fs.writeFileString(runner, runnerSource(authorize));

    const request = yield* Schema.encodeEffect(Schema.fromJsonString(SqlRequest))({
      dbPath: client.config.filename,
      setup: viewStatements(AgentId.make("agent-a")),
      policy: transcriptPolicy,
      sql: runaway,
      maxRows: 200,
      maxChars: 24_000,
      maxCell: 1000,
      deadlineMs,
    });

    yield* fs.writeFileString(requestFile, request);

    const parent = yield* spawner.spawn(
      ChildProcess.make(process.execPath, [
        "-e",
        `const [runner, request] = process.argv.slice(-2);
         const child = Bun.spawn([process.execPath, runner], { stdin: Bun.file(request), stdout: "ignore", stderr: "ignore" });
         console.log(child.pid);
         setInterval(() => {}, 1000);`,
        runner,
        requestFile,
      ]),
    );

    const childPid = yield* parent.stdout.pipe(
      Stream.decodeText,
      Stream.take(1),
      Stream.mkString,
      Effect.map((text) => Number(text.trim())),
    );

    yield* Effect.addFinalizer(() =>
      Effect.ignore(
        Effect.try({ try: () => process.kill(childPid, "SIGKILL"), catch: () => "already gone" }),
      ),
    );

    return { parent, childPid };
  });

/** Succeeds once process `pid` is gone, checking every 50 ms; fails after `within`. */
const gone = (pid: number, within: Duration.Input) =>
  Effect.try({ try: () => process.kill(pid, 0), catch: () => "gone" }).pipe(
    Effect.flip,
    Effect.retry(Schedule.spaced("50 millis")),
    Effect.timeout(within),
  );

describe("the query process", () => {
  it.live(
    "exits when the daemon that started it dies mid-query",
    () =>
      Effect.gen(function* () {
        const { parent, childPid } = yield* runawayUnderParent(60_000);

        yield* Effect.sleep("300 millis");
        // Only the parent, as a crash would: killing its process group would take the child too.
        yield* Effect.sync(() => process.kill(parent.pid, "SIGKILL"));

        yield* gone(childPid, "5 seconds");
      }).pipe(Effect.scoped, Effect.provide([fileSqlite, spawnerLayer])),
    20_000,
  );

  it.live(
    "exits at its own deadline while SQLite is still stepping",
    () =>
      Effect.gen(function* () {
        const { childPid } = yield* runawayUnderParent(500);

        yield* gone(childPid, "5 seconds");
      }).pipe(Effect.scoped, Effect.provide([fileSqlite, spawnerLayer])),
    20_000,
  );
});
