import type { Options, SDKMessage, SDKResultMessage } from "@anthropic-ai/claude-agent-sdk";
import { query } from "@anthropic-ai/claude-agent-sdk";
import type { AnswerRequest } from "@gloaming/caw-plugin-sdk/harness";
import { Effect, Match, Option, Result, Schema, Stream } from "effect";
import { claudeError } from "./claude-error.ts";
import { claudeExecutable } from "./claude-executable.ts";
import { sessionEnv } from "./session-env.ts";

const systemPrompt =
  "Answer the request with JSON that matches the required schema. Do not do anything else.";

/**
 * One tool-less, isolated call: no built-in tools, no settings, CLAUDE.md or
 * skills from disk, and no saved transcript. Claude Code answers with
 * `outputFormat` through its own structured-output tool, which `tools: []`
 * leaves in place; `maxTurns` gives the model a retry when its first answer
 * does not validate.
 */
export const answerOptions = (options: {
  readonly executable: string;
  readonly model: string;
  readonly request: AnswerRequest;
}): Options => ({
  pathToClaudeCodeExecutable: options.executable,
  model: options.model,
  env: sessionEnv(options.request.env),
  systemPrompt,
  tools: [],
  settingSources: [],
  persistSession: false,
  maxTurns: 3,
  outputFormat: { type: "json_schema", schema: options.request.schema },
});

const isJson = Schema.is(Schema.Json);

/** The JSON a finished call answered with, or why it has none. */
export const answerOf = (result: SDKResultMessage): Result.Result<Schema.Json, string> =>
  Match.value(result).pipe(
    Match.when({ subtype: "success", is_error: false }, ({ structured_output: output }) =>
      isJson(output) && output !== undefined
        ? Result.succeed(output)
        : Result.fail("Claude Code finished without a structured answer."),
    ),
    Match.when({ subtype: "success" }, ({ result: text }) => Result.fail(text)),
    Match.orElse(({ errors, subtype }) =>
      Result.fail(errors.length > 0 ? errors.join("\n") : subtype),
    ),
  );

/** `Harness.answer` for Claude, on `model` whatever the profile's model is. */
export const claudeAnswer = (model: string) =>
  Effect.fn("ClaudeHarness.answer")(function* (request: AnswerRequest) {
    const executable = yield* claudeExecutable(request.env["PATH"] ?? "");
    const options = answerOptions({ executable, model, request });

    const session = yield* Effect.acquireRelease(
      Effect.try({
        try: () => query({ prompt: request.prompt, options }),
        catch: (cause) => claudeError("Claude Code failed to start", cause),
      }),
      (started) => Effect.sync(() => started.close()),
    );

    const result = yield* Stream.fromAsyncIterable(session, (cause) =>
      claudeError("Claude Code stopped unexpectedly", cause),
    ).pipe(
      Stream.filter(
        (message: SDKMessage): message is SDKResultMessage => message.type === "result",
      ),
      Stream.runHead,
    );

    if (Option.isNone(result)) {
      return yield* claudeError("Claude Code ended without a result.", undefined);
    }

    return yield* Result.match(answerOf(result.value), {
      onSuccess: Effect.succeed,
      onFailure: (message) => Effect.fail(claudeError(message, result.value)),
    });
  }, Effect.scoped);
