import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { executionValue } from "./executor-output.ts";

/** What `executor execute` printed in each case, trimmed to the fields Caw reads. */
const printed = {
  returned: `{"status":"completed","execution":{"ok":true,"value":{"a":1},"toolCalls":[]},"unavailableApps":[]}`,
  returnedNothing: `{"status":"completed","execution":{"ok":true,"toolCalls":[]}}`,
  threw: `{"status":"completed","execution":{"ok":false,"error":{"kind":"ExecutionFailure","message":"Uncaught: boom"}}}`,
  paused: `{"status":"approval-required","requestId":"req_1","approvalUrl":"https://example.com"}`,
};

const failure = (stdout: string) => Effect.flip(executionValue(stdout));

describe("executor output", () => {
  it.effect("is the program's returned value, null when it returned nothing", () =>
    Effect.gen(function* () {
      expect(yield* executionValue(printed.returned)).toEqual({ a: 1 });
      expect(yield* executionValue(printed.returnedNothing)).toBeNull();
    }),
  );

  it.effect(
    "fails with ExecutorError when the program threw, paused or printed something else",
    () =>
      Effect.gen(function* () {
        const threw = yield* failure(printed.threw);
        const paused = yield* failure(printed.paused);
        const unreadable = yield* failure("Not signed in");

        expect([threw._tag, paused._tag, unreadable._tag]).toEqual([
          "ExecutorError",
          "ExecutorError",
          "ExecutorError",
        ]);
        expect(threw.message).toContain("Uncaught: boom");
        expect(paused.message).toContain("approval");
        expect(unreadable.message).toContain("Unreadable");
      }),
  );
});
