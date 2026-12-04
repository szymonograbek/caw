import { Array, DateTime, Effect, Option, Schema } from "effect";
import { EventName } from "@gloaming/caw-plugin-sdk/event-log";

/** Seconds between two runs of a Watch; at least 10, so a Watch cannot hammer Executor. */
export const EverySeconds = Schema.Int.check(Schema.isGreaterThanOrEqualTo(10)).pipe(
  Schema.brand("EverySeconds"),
);

export type EverySeconds = typeof EverySeconds.Type;

/**
 * An Executor program run every `everySeconds`, whose results are published
 * as `executor.<name>` Events. Its `state` is what its last successful run
 * returned, `null` before the first.
 */
export class Watch extends Schema.Class<Watch, { readonly brand: unique symbol }>("Watch")({
  name: EventName,
  program: Schema.String,
  everySeconds: EverySeconds,
  state: Schema.Json,
  lastRunAt: Schema.Option(Schema.DateTimeUtc),
  lastError: Schema.Option(Schema.String),
  createdAt: Schema.DateTimeUtc,
}) {}

/** One Event a run asks to publish; its `key` makes publishing it again a no-op. */
const WatchEvent = Schema.Struct({
  key: Schema.NonEmptyString,
  data: Schema.Json,
});

/** What a Watch's program returns. `warnings` are logged. */
export const WatchOutput = Schema.Struct({
  events: Schema.Array(WatchEvent),
  state: Schema.Json,
  warnings: Schema.Array(Schema.String).pipe(Schema.withDecodingDefaultKey(Effect.succeed([]))),
});

export type WatchOutput = typeof WatchOutput.Type;

const stateLiteral = Schema.encodeSync(Schema.fromJsonString(Schema.Json));

/**
 * The program Executor runs: the Watch's own, with its previous `state` in
 * scope. A JSON text is a valid JavaScript expression, so `state` needs no
 * other escaping.
 */
export const runnableProgram = (watch: Watch): string =>
  `const state = ${stateLiteral(watch.state)};\n${watch.program}`;

/** When a Watch runs next: `everySeconds` after its last run, or at once if it never ran. */
export const nextRunAt = (watch: Watch): DateTime.Utc =>
  Option.match(watch.lastRunAt, {
    onNone: () => watch.createdAt,
    onSome: (ranAt) => DateTime.add(ranAt, { seconds: watch.everySeconds }),
  });

/** The Watches whose next run is at or before `now`. */
export const dueWatches = (
  watches: ReadonlyArray<Watch>,
  now: DateTime.Utc,
): ReadonlyArray<Watch> =>
  watches.filter((watch) => DateTime.isLessThanOrEqualTo(nextRunAt(watch), now));

/** The soonest next run among `watches`, none when there are no Watches. */
export const soonestRun = (watches: ReadonlyArray<Watch>): Option.Option<DateTime.Utc> =>
  Array.match(watches, {
    onEmpty: () => Option.none(),
    onNonEmpty: ([first, ...rest]) =>
      Option.some(
        rest.reduce((soonest, watch) => DateTime.min(soonest, nextRunAt(watch)), nextRunAt(first)),
      ),
  });
