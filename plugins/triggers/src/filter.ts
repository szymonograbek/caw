import { Array, Option, Predicate, Result, Schema } from "effect";

/** A dotted path into an Event's data, such as `account` or `to.0`; a number segment indexes an array. */
export const FilterPath = Schema.String.check(
  Schema.isPattern(/^[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*$/, {
    expected: "dot-separated segments of letters, digits, _ and -",
  }),
).pipe(Schema.brand("FilterPath"));

export type FilterPath = typeof FilterPath.Type;

/**
 * One test on an Event's data. `Equals` holds when the value at `path` is a
 * scalar whose text is exactly `value`; `Contains` when that text contains
 * `value`, ignoring case. A missing path, an object or an array never holds.
 */
export const Filter = Schema.TaggedUnion({
  Equals: { path: FilterPath, value: Schema.String },
  Contains: { path: FilterPath, value: Schema.String },
});

export type Filter = typeof Filter.Type;

const operator = { Equals: "=", Contains: "~" } as const;

/** The `--where` text of a filter: `<path>=<value>` or `<path>~<text>`. */
export const printFilter = (filter: Filter): string =>
  `${filter.path}${operator[filter._tag]}${filter.value}`;

const isFilterPath = Schema.is(FilterPath);

/** Reads `--where` text; the path ends at the first `=` or `~`, so the value may hold either. */
export const parseFilter = (text: string): Result.Result<Filter, string> => {
  const at = text.search(/[=~]/);

  if (at === -1) {
    return Result.fail(`--where ${text} needs <path>=<value> or <path>~<text>.`);
  }

  const path = text.slice(0, at);
  const value = text.slice(at + 1);

  if (!isFilterPath(path)) {
    return Result.fail(`--where ${text}: "${path}" is not a dotted path such as from or to.0.`);
  }

  return Result.succeed(
    text[at] === "="
      ? Filter.cases.Equals.make({ path, value })
      : Filter.cases.Contains.make({ path, value }),
  );
};

const isJsonArray = Schema.is(Schema.Array(Schema.Json));
const isJsonObject = Schema.is(Schema.Record(Schema.String, Schema.Json));

const child = (parent: Schema.Json, segment: string): Option.Option<Schema.Json> => {
  if (isJsonArray(parent)) {
    return /^\d+$/.test(segment) ? Array.get(parent, Number(segment)) : Option.none();
  }

  if (isJsonObject(parent) && Object.hasOwn(parent, segment)) {
    return Option.fromUndefinedOr(parent[segment]);
  }

  return Option.none();
};

/** The text a filter compares: a string as is, a number, boolean or null as JSON writes it. */
const scalarText = (value: Schema.Json): Option.Option<string> =>
  Predicate.isString(value) ||
  Predicate.isNumber(value) ||
  Predicate.isBoolean(value) ||
  value === null
    ? Option.some(String(value))
    : Option.none();

const textAt = (data: Schema.Json, path: FilterPath): Option.Option<string> =>
  Option.flatMap(
    path
      .split(".")
      .reduce<Option.Option<Schema.Json>>(
        (found, segment) => Option.flatMap(found, (parent) => child(parent, segment)),
        Option.some(data),
      ),
    scalarText,
  );

export const holds = (filter: Filter, data: Schema.Json): boolean =>
  Option.match(textAt(data, filter.path), {
    onNone: () => false,
    onSome: (text) =>
      Filter.match(filter, {
        Equals: ({ value }) => text === value,
        Contains: ({ value }) => text.toLowerCase().includes(value.toLowerCase()),
      }),
  });

/** The first filter `data` fails, or none when every filter holds. */
export const firstMiss = (
  filters: ReadonlyArray<Filter>,
  data: Schema.Json,
): Option.Option<Filter> => Array.findFirst(filters, (filter) => !holds(filter, data));
