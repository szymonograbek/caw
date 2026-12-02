import { PluginContext } from "@gloaming/caw-plugin-sdk/plugin";
import { Effect, Option, Redacted, Schema } from "effect";
import { SecureRandom } from "effect/crypto";

const TOKEN_KEY = "token";

const TOKEN_BYTES = 32;

const toHex = (bytes: Uint8Array) =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");

/**
 * The bearer token every API request must carry. It is generated on the
 * first start and kept in the Plugin's key-value store, so a UI keeps working
 * across restarts.
 */
export const webToken = Effect.gen(function* () {
  const context = yield* PluginContext;
  const stored = yield* context.get(TOKEN_KEY, Schema.String);

  if (Option.isSome(stored)) {
    return Redacted.make(stored.value);
  }

  const random = yield* SecureRandom.SecureRandom;
  const token = toHex(yield* random.randomBytes(TOKEN_BYTES));

  yield* context.set(TOKEN_KEY, Schema.String, token);

  return Redacted.make(token);
});
