import { asc, eq } from "drizzle-orm";
import * as SqliteDrizzle from "drizzle-orm/effect-sqlite-bun";
import { Array, Context, DateTime, Effect, Layer, Option, Schema } from "effect";
import { EventName } from "@gloaming/caw-plugin-sdk/event-log";
import type { EverySeconds } from "./watch.ts";
import { EverySeconds as EverySecondsSchema, Watch } from "./watch.ts";
import { watchesTable } from "./watches-table.ts";

export class WatchExists extends Schema.TaggedError<
  WatchExists,
  { readonly brand: unique symbol }
>()("WatchExists", { watch: EventName }) {}

type WatchRow = typeof watchesTable.$inferSelect;

const StateJson = Schema.fromJsonString(Schema.Json);

const encodeState = Schema.encodeSync(StateJson);

/** Only this module writes the column, always through `encodeState`. */
const decodeState = Schema.decodeSync(StateJson);

const decodeRow = (row: WatchRow): Watch =>
  new Watch({
    name: EventName.make(row.name),
    program: row.program,
    everySeconds: EverySecondsSchema.make(row.everySeconds),
    state: decodeState(row.stateJson),
    lastRunAt: Option.map(Option.fromNullishOr(row.lastRunAt), DateTime.makeUnsafe),
    lastError: Option.fromNullishOr(row.lastError),
    createdAt: DateTime.makeUnsafe(row.createdAt),
  });

export interface NewWatch {
  readonly name: EventName;
  readonly program: string;
  readonly everySeconds: EverySeconds;
}

/** Watches in the core database. */
export class WatchStore extends Context.Service<
  WatchStore,
  {
    readonly add: (watch: NewWatch) => Effect.Effect<Watch, WatchExists>;
    /** By name. */
    readonly list: Effect.Effect<ReadonlyArray<Watch>>;
    readonly get: (name: EventName) => Effect.Effect<Option.Option<Watch>>;
    /** Whether a Watch with that name existed. */
    readonly remove: (name: EventName) => Effect.Effect<boolean>;
    /** A run at `at` succeeded and returned `state`. A removed Watch stays removed. */
    readonly recordSuccess: (
      name: EventName,
      state: Schema.Json,
      at: DateTime.Utc,
    ) => Effect.Effect<void>;
    /** A run at `at` failed; the state stays as it was. */
    readonly recordFailure: (
      name: EventName,
      error: string,
      at: DateTime.Utc,
    ) => Effect.Effect<void>;
  }
>()("@caw/plugin-executor/WatchStore") {
  static readonly layer = Layer.effect(
    WatchStore,
    Effect.gen(function* () {
      const db = yield* SqliteDrizzle.makeWithDefaults();

      const add = Effect.fn("WatchStore.add")(function* (watch: NewWatch) {
        const now = yield* DateTime.now;

        const rows = yield* db
          .insert(watchesTable)
          .values({
            name: watch.name,
            program: watch.program,
            everySeconds: watch.everySeconds,
            stateJson: encodeState(null),
            lastRunAt: null,
            lastError: null,
            createdAt: DateTime.toEpochMillis(now),
          })
          .onConflictDoNothing()
          .returning()
          .pipe(Effect.orDie);

        return yield* Option.match(Array.head(rows), {
          onNone: () => Effect.fail(new WatchExists({ watch: watch.name })),
          onSome: (row) => Effect.succeed(decodeRow(row)),
        });
      });

      const list = db
        .select()
        .from(watchesTable)
        .orderBy(asc(watchesTable.name))
        .pipe(Effect.orDie, Effect.map(Array.map(decodeRow)));

      const get = Effect.fn("WatchStore.get")((name: EventName) =>
        db
          .select()
          .from(watchesTable)
          .where(eq(watchesTable.name, name))
          .pipe(
            Effect.orDie,
            Effect.map((rows) => Option.map(Array.head(rows), decodeRow)),
          ),
      );

      const remove = Effect.fn("WatchStore.remove")(function* (name: EventName) {
        const removed = yield* db
          .delete(watchesTable)
          .where(eq(watchesTable.name, name))
          .returning({ name: watchesTable.name });

        return removed.length > 0;
      }, Effect.orDie);

      const recordSuccess = Effect.fn("WatchStore.recordSuccess")(function* (
        name: EventName,
        state: Schema.Json,
        at: DateTime.Utc,
      ) {
        yield* db
          .update(watchesTable)
          .set({
            stateJson: encodeState(state),
            lastRunAt: DateTime.toEpochMillis(at),
            lastError: null,
          })
          .where(eq(watchesTable.name, name));
      }, Effect.orDie);

      const recordFailure = Effect.fn("WatchStore.recordFailure")(function* (
        name: EventName,
        error: string,
        at: DateTime.Utc,
      ) {
        yield* db
          .update(watchesTable)
          .set({ lastRunAt: DateTime.toEpochMillis(at), lastError: error })
          .where(eq(watchesTable.name, name));
      }, Effect.orDie);

      return { add, list, get, remove, recordSuccess, recordFailure };
    }),
  );
}
