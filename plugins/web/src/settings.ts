import { Effect, Schema } from "effect";

export const WebSettings = Schema.Struct({
  /** The port on 127.0.0.1; 0 picks a free one at each start (`caw web` prints it). */
  port: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 65535 })).pipe(
    Schema.withDecodingDefaultKey(Effect.succeed(0)),
  ),
  /** The author name and id of every message posted through the API. */
  person: Schema.NonEmptyString.pipe(Schema.withDecodingDefaultKey(Effect.succeed("you"))),
  /** How long the person must stop saving a Page before its Page review runs. */
  reviewDelaySeconds: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)).pipe(
    Schema.withDecodingDefaultKey(Effect.succeed(20)),
  ),
});

export type WebSettings = typeof WebSettings.Type;
