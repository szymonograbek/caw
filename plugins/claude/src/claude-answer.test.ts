import type { SDKResultMessage } from "@anthropic-ai/claude-agent-sdk";
import { describe, expect, it } from "@effect/vitest";
import { HarnessName, ProfileName } from "@gloaming/caw-plugin-sdk/ids";
import { Profile } from "@gloaming/caw-plugin-sdk/profile";
import { Option, Result, Schema } from "effect";
import { answerOf, answerOptions } from "./claude-answer.ts";
import { resultBase } from "./testing/result-message.ts";

const success = (structuredOutput: Schema.Json | undefined): SDKResultMessage => ({
  ...resultBase,
  type: "result",
  subtype: "success",
  is_error: false,
  result: "",
  structured_output: structuredOutput,
});

const schema = {
  type: "object",
  properties: { matches: { type: "boolean" }, reason: { type: "string" } },
  required: ["matches", "reason"],
};

const request = {
  profile: new Profile({
    name: ProfileName.make("default"),
    harness: HarnessName.make("claude"),
    env: {},
    model: Option.some("opus"),
    effort: Option.some("max"),
    cwd: Option.none(),
    settingSources: Option.some(["user", "project"]),
  }),
  env: { PATH: "/usr/bin", CLAUDE_CONFIG_DIR: "/home/ada/.claude-work" },
  prompt: "Is this about coding?",
  schema,
};

describe("Claude answers", () => {
  it("asks the small model for the schema with no tools and no settings from disk", () => {
    const options = answerOptions({ executable: "/usr/bin/claude", model: "haiku", request });

    expect(options).toMatchObject({
      pathToClaudeCodeExecutable: "/usr/bin/claude",
      model: "haiku",
      tools: [],
      settingSources: [],
      persistSession: false,
      outputFormat: { type: "json_schema", schema },
      env: { PATH: "/usr/bin", CLAUDE_CONFIG_DIR: "/home/ada/.claude-work" },
    });
    expect(options).not.toHaveProperty("mcpServers");
    expect(options).not.toHaveProperty("effort");
  });

  it("answers with the result's structured output", () => {
    expect(answerOf(success({ matches: true, reason: "CI" }))).toEqual(
      Result.succeed({ matches: true, reason: "CI" }),
    );
  });

  it("fails when the result has no structured output or the run failed", () => {
    expect(Result.isFailure(answerOf(success(undefined)))).toBe(true);
    expect(
      answerOf({
        ...resultBase,
        type: "result",
        subtype: "error_max_structured_output_retries",
        errors: ["The answer never matched the schema"],
      }),
    ).toEqual(Result.fail("The answer never matched the schema"));
  });
});
