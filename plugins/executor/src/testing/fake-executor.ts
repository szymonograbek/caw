import * as Vm from "node:vm";
import { Effect, Layer, Ref, Schema } from "effect";
import { Executor } from "../executor.ts";
import { ExecutorError } from "../executor-output.ts";

/** A tool: an async function of its input. */
type Tool = (input: never) => Promise<object>;

/** What Executor gives a program: `tools`, a tree of async functions. */
export interface Tools {
  readonly [name: string]: Tool | Tools;
}

const toJson = Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.Json));

const toText = Schema.encodeUnknownEffect(Schema.fromJsonString(Schema.Unknown));

/**
 * Runs `program` as Executor does: the body of an async function with
 * `tools` in scope, its result passed through JSON. A program that throws
 * fails as Executor reports it.
 */
export const runProgram = (
  program: string,
  tools: Tools,
): Effect.Effect<Schema.Json, ExecutorError> =>
  Effect.tryPromise({
    try: () => {
      const result: unknown = Vm.runInNewContext(`(async () => {\n${program}\n})()`, { tools });

      return Promise.resolve(result);
    },
    catch: (error) => new ExecutorError({ message: `The program failed: ${String(error)}` }),
  }).pipe(
    Effect.flatMap((value) => toText(value ?? null)),
    Effect.flatMap(toJson),
    Effect.catchTag("SchemaError", (error) =>
      Effect.fail(new ExecutorError({ message: `The program returned no JSON: ${error.message}` })),
    ),
  );

/** An `Executor` over fake `tools`, keeping every program it ran. */
export const fakeExecutor = (tools: Tools) =>
  Effect.gen(function* () {
    const programs = yield* Ref.make<ReadonlyArray<string>>([]);
    const down = yield* Ref.make(false);

    const layer = Layer.succeed(Executor)({
      execute: (program) =>
        Ref.update(programs, (all) => [...all, program]).pipe(
          Effect.andThen(Ref.get(down)),
          Effect.flatMap((isDown) =>
            isDown
              ? Effect.fail(new ExecutorError({ message: "executor exited with 1" }))
              : runProgram(program, tools),
          ),
        ),
    });

    return {
      layer,
      programs: Ref.get(programs),
      /** Makes every later run fail, as when the CLI cannot reach Executor. */
      setDown: (isDown: boolean) => Ref.set(down, isDown),
    };
  });
