import { Effect, Schema } from "effect";

export const ExecutorSettings = Schema.Struct({
  /** The `executor` CLI to run: a name on the daemon's PATH or an absolute path. */
  command: Schema.NonEmptyString.pipe(Schema.withDecodingDefaultKey(Effect.succeed("executor"))),
});

export type ExecutorSettings = typeof ExecutorSettings.Type;
