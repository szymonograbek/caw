import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import { parseDotEnv, updateDotEnv } from "./env-file.ts";

const Entries = Schema.Record(
  Schema.String.check(Schema.isPattern(/^[A-Z_][A-Z0-9_]{0,15}$/)),
  Schema.String.check(Schema.isPattern(/^[\w #./:-]{0,20}$/)),
);

const sameEntries = Schema.toEquivalence(Schema.Record(Schema.String, Schema.String));

describe("updateDotEnv", () => {
  it("replaces a key in place and appends new keys, keeping comments and other lines", () => {
    expect(updateDotEnv("# mine\nOTHER=1\nTOKEN=old\n", { TOKEN: "new value", ADDED: "x" })).toBe(
      '# mine\nOTHER=1\nTOKEN="new value"\nADDED=x\n',
    );
  });

  it.prop(
    "reads back every entry it wrote, over the lines already there",
    { before: Entries, entries: Entries },
    ({ before, entries }) => {
      const written = updateDotEnv(updateDotEnv("# kept\n", before), entries);

      return (
        written.startsWith("# kept\n") &&
        sameEntries(parseDotEnv(written), { ...before, ...entries })
      );
    },
    { arbitrary: { seed: 11 } },
  );
});
