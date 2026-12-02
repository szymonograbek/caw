import { describe, it } from "@effect/vitest";
import { Schema } from "effect";
import { withoutSaves } from "./page-desk.ts";

const Text = Schema.String.check(Schema.isPattern(/^[ab# \n]{0,40}$/));

const Words = Schema.String.check(Schema.isPattern(/^[ab ]{0,8}$/));

const Cut = Schema.Finite.check(Schema.isBetween({ minimum: 0, maximum: 1 }));

const seed = { arbitrary: { seed: 20261202 } };

describe("withoutSaves", () => {
  it.prop(
    "takes out the person's save and keeps what the Agent appended after it",
    { base: Text, words: Words, appended: Text, cut: Cut },
    ({ base, words, appended, cut }) => {
      const at = Math.floor(base.length * cut);
      const typed = `${base.slice(0, at)}«${words}»${base.slice(at)}`;

      return withoutSaves(typed + appended, [{ before: base, after: typed }]) === base + appended;
    },
    seed,
  );
});
