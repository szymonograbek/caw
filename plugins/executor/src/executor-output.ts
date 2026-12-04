import { Effect, Match, Schema } from "effect";

export class ExecutorError extends Schema.TaggedError<
  ExecutorError,
  { readonly brand: unique symbol }
>()("ExecutorError", { message: Schema.String }) {}

const Finished = Schema.Struct({
  status: Schema.Literal("completed"),
  execution: Schema.Union([
    Schema.Struct({
      ok: Schema.Literal(true),
      /** Absent when the program returns nothing. */
      value: Schema.Json.pipe(Schema.withDecodingDefaultKey(Effect.succeed(null))),
    }),
    Schema.Struct({
      ok: Schema.Literal(false),
      error: Schema.Struct({ kind: Schema.String, message: Schema.String }),
    }),
  ]),
});

/** A call in the program waits for a person; a daemon cannot answer it. */
const Paused = Schema.Struct({ status: Schema.Literals(["approval-required", "input-required"]) });

/** What `executor execute` prints on stdout. */
const ExecuteOutput = Schema.fromJsonString(Schema.Union([Finished, Paused]));

/**
 * The value an `executor execute` run returned, read from its stdout. A
 * program that threw, a paused call and output in any other shape are
 * `ExecutorError`s.
 */
export const executionValue = (stdout: string): Effect.Effect<Schema.Json, ExecutorError> =>
  Schema.decodeEffect(ExecuteOutput)(stdout).pipe(
    Effect.mapError(
      (error) => new ExecutorError({ message: `Unreadable executor output: ${error.message}` }),
    ),
    Effect.flatMap((output) =>
      Match.value(output).pipe(
        Match.discriminatorsExhaustive("status")({
          completed: ({ execution }) =>
            execution.ok
              ? Effect.succeed(execution.value)
              : Effect.fail(
                  new ExecutorError({
                    message: `The program failed (${execution.error.kind}): ${execution.error.message}`,
                  }),
                ),
          "approval-required": () =>
            Effect.fail(
              new ExecutorError({
                message: "A tool call waits for approval, which Caw cannot give",
              }),
            ),
          "input-required": () =>
            Effect.fail(
              new ExecutorError({ message: "A tool call asks for input, which Caw cannot give" }),
            ),
        }),
      ),
    ),
  );
