import { Effect, Schema } from "effect";

export const TranscriptSettings = Schema.Struct({
  /**
   * Whether tool calls, tool results and Background Turns are recorded beside
   * what was said. Tool input and output can hold secrets and grow the database.
   */
  recordWork: Schema.Boolean.pipe(Schema.withDecodingDefaultKey(Effect.succeed(true))),
});

export type TranscriptSettings = typeof TranscriptSettings.Type;
