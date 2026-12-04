import { Effect, Schema } from "effect";

export const ClaudeSettings = Schema.Struct({
  /** The model of one-off structured answers (`Harness.answer`), such as Trigger conditions. */
  smallModel: Schema.NonEmptyString.pipe(Schema.withDecodingDefaultKey(Effect.succeed("haiku"))),
});

export type ClaudeSettings = typeof ClaudeSettings.Type;
