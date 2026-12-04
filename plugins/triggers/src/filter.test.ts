import { describe, expect, it } from "@effect/vitest";
import { Option, Predicate, Result, Schema } from "effect";
import { Filter, FilterPath, firstMiss, holds, parseFilter, printFilter } from "./filter.ts";

const seed = { arbitrary: { seed: 11 } };

const encodeJson = Schema.encodeSync(Schema.fromJsonString(Schema.Json));

/** Data holding `value` at `path`, built without the code under test. */
const placeAt = (path: FilterPath, value: Schema.Json): Schema.Json =>
  path.split(".").reduceRight<Schema.Json>((inner, segment) => ({ [segment]: inner }), value);

const Scalar = Schema.Union([Schema.String, Schema.Finite, Schema.Boolean, Schema.Null]);

describe("--where", () => {
  it.prop(
    "parses back to the filter it was printed from",
    { filter: Filter },
    ({ filter }) => {
      const parsed = parseFilter(printFilter(filter));

      return Result.isSuccess(parsed) && Schema.toEquivalence(Filter)(parsed.success, filter);
    },
    seed,
  );

  it("keeps = and ~ after the path as part of the value", () => {
    expect(parseFilter("subject~a=b")).toEqual(
      Result.succeed(
        Filter.cases.Contains.make({ path: FilterPath.make("subject"), value: "a=b" }),
      ),
    );
  });
});

describe("Equals", () => {
  it.prop(
    "holds on the text JSON writes for the scalar at its path",
    { path: FilterPath, value: Scalar },
    ({ path, value }) =>
      holds(
        Filter.cases.Equals.make({
          path,
          value: Predicate.isString(value) ? value : encodeJson(value),
        }),
        placeAt(path, value),
      ),
    seed,
  );

  it.prop(
    "fails on any other text, and on an object at its path",
    { path: FilterPath, value: Schema.String, other: Schema.String },
    ({ path, value, other }) =>
      !holds(
        Filter.cases.Equals.make({ path, value: `${value}${other}x` }),
        placeAt(path, value),
      ) && !holds(Filter.cases.Equals.make({ path, value }), placeAt(path, { value })),
    seed,
  );

  it.prop(
    "fails when the path is missing",
    { path: FilterPath, data: Schema.Json, value: Schema.String },
    ({ path, data, value }) =>
      !holds(Filter.cases.Equals.make({ path, value }), { [`${path}-other`]: data }),
    seed,
  );
});

describe("Contains", () => {
  it.prop(
    "holds on any part of the text at its path, in any case",
    { path: FilterPath, before: Schema.String, part: Schema.String, after: Schema.String },
    ({ path, before, part, after }) =>
      holds(
        Filter.cases.Contains.make({ path, value: part }),
        placeAt(path, `${before}${part.toLowerCase()}${after}`),
      ),
    seed,
  );

  it("indexes lists with number segments", () => {
    const data = { to: ["ada@example.com", "bob@example.com"] };

    expect(
      holds(Filter.cases.Contains.make({ path: FilterPath.make("to.1"), value: "BOB" }), data),
    ).toBe(true);
    expect(
      holds(Filter.cases.Equals.make({ path: FilterPath.make("to.2"), value: "" }), data),
    ).toBe(false);
  });
});

describe("firstMiss", () => {
  it("is the first filter that fails, or none when all hold", () => {
    const account = Filter.cases.Equals.make({ path: FilterPath.make("account"), value: "me" });
    const subject = Filter.cases.Contains.make({ path: FilterPath.make("subject"), value: "pr" });

    expect(firstMiss([account, subject], { account: "me", subject: "My PR" })).toEqual(
      Option.none(),
    );
    expect(firstMiss([account, subject], { account: "me", subject: "Lunch" })).toEqual(
      Option.some(subject),
    );
    expect(firstMiss([], null)).toEqual(Option.none());
  });
});
