import { assert, describe, it } from "@effect/vitest";
import { Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import { ApiError } from "./apiProblem.ts";
import { LoadState, loadStateOf } from "./loadState.ts";

const unavailable = new ApiError({ problem: "Unavailable", cause: undefined });

describe("what a load shows", () => {
  it("nothing yet is loading, and an answer is loaded", () => {
    assert.deepStrictEqual(
      loadStateOf(AsyncResult.initial<string, ApiError>()),
      LoadState.Loading(),
    );
    assert.deepStrictEqual(
      loadStateOf(AsyncResult.success<string, ApiError>("board")),
      LoadState.Loaded({ value: "board" }),
    );
  });

  it("a reload that fails keeps what was on screen", () => {
    const failed = AsyncResult.failWithPrevious<string, ApiError>(unavailable, {
      previous: Option.some(AsyncResult.success("board")),
    });

    assert.deepStrictEqual(loadStateOf(failed), LoadState.Loaded({ value: "board" }));
  });

  it("a first load that fails says why, and shows loading again while it is retried", () => {
    assert.deepStrictEqual(
      loadStateOf(AsyncResult.fail<ApiError, string>(unavailable)),
      LoadState.Failed({ problem: "Unavailable" }),
    );
    assert.deepStrictEqual(
      loadStateOf(AsyncResult.fail<ApiError, string>(unavailable, { waiting: true })),
      LoadState.Loading(),
    );
  });
});
