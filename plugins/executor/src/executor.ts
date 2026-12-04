import type { Schema } from "effect";
import { Context, Effect, Layer, Stream } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import { ExecutorError, executionValue } from "./executor-output.ts";

/** A run longer than this is stopped; a Watch's poll takes seconds. */
const runTimeout = "2 minutes";

/** The `executor` CLI, which runs JavaScript programs over the person's Executor apps. */
export class Executor extends Context.Service<
  Executor,
  {
    /**
     * Runs `program` with `executor execute` and returns what it returned. A
     * program whose tool call waits for a person fails, since nobody can answer.
     */
    readonly execute: (program: string) => Effect.Effect<Schema.Json, ExecutorError>;
  }
>()("@caw/plugin-executor/Executor") {
  /** Runs `command` (`executor`, or a path to it) as a child process, the program on its stdin. */
  static readonly layer = (command: string) =>
    Layer.effect(
      Executor,
      Effect.gen(function* () {
        const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;

        const run = (program: string) =>
          Effect.scoped(
            Effect.gen(function* () {
              const handle = yield* spawner.spawn(
                ChildProcess.make(command, ["execute", "--file", "-"], {
                  stdin: Stream.make(new TextEncoder().encode(program)),
                }),
              );

              const [stdout, stderr, code] = yield* Effect.all(
                [
                  Stream.mkString(Stream.decodeText(handle.stdout)),
                  Stream.mkString(Stream.decodeText(handle.stderr)),
                  handle.exitCode,
                ],
                { concurrency: 3 },
              );

              return code === 0
                ? stdout
                : yield* new ExecutorError({
                    message: `${command} exited with ${code}: ${stderr.trim() || stdout.trim()}`,
                  });
            }),
          ).pipe(
            Effect.catchTag("PlatformError", (error) =>
              Effect.fail(
                new ExecutorError({ message: `Running ${command} failed: ${error.message}` }),
              ),
            ),
          );

        const execute = Effect.fn("Executor.execute")((program: string) =>
          run(program).pipe(
            Effect.flatMap(executionValue),
            Effect.timeoutOrElse({
              duration: runTimeout,
              orElse: () =>
                Effect.fail(new ExecutorError({ message: `No answer after ${runTimeout}` })),
            }),
          ),
        );

        return { execute };
      }),
    );
}
