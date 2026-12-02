import { Effect, Schema } from "effect";

export const DreamSettings = Schema.Struct({
  /** Whether Dreams run on their own; `caw dream run` works either way. */
  enabled: Schema.Boolean.pipe(Schema.withDecodingDefaultKey(Effect.succeed(true))),
  /** The least time between two of an Agent's scheduled Dreams. */
  everyHours: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)).pipe(
    Schema.withDecodingDefaultKey(Effect.succeed(24)),
  ),
});

export type DreamSettings = typeof DreamSettings.Type;
