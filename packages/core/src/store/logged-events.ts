import type { EventCursor } from "@gloaming/caw-plugin-sdk/event-log";
import { EventSeq, EventType, LoggedEvent } from "@gloaming/caw-plugin-sdk/event-log";
import { asc, desc, eq, gt, lt, max } from "drizzle-orm";
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import type { DateTime } from "effect";
import { Clock, Context, Effect, Layer, Option, Schema } from "effect";
import { Database } from "./database.ts";

const eventsTable = sqliteTable("events", {
  seq: integer("seq").primaryKey({ autoIncrement: true }),
  type: text("type").notNull(),
  key: text("key"),
  dataJson: text("data_json").notNull(),
  at: integer("at").notNull(),
});

const DataJson = Schema.fromJsonString(Schema.Json);

const EventRow = Schema.Struct({
  seq: EventSeq,
  type: EventType,
  dataJson: DataJson,
  at: Schema.DateTimeUtcFromMillis,
});

const decodeRow = Schema.decodeUnknownEffect(EventRow);
const encodeData = Schema.encodeEffect(DataJson);

const toLogged = (row: typeof eventsTable.$inferSelect) =>
  decodeRow(row).pipe(
    Effect.orDie,
    Effect.map(({ seq, type, dataJson, at }) => new LoggedEvent({ seq, type, data: dataJson, at })),
  );

/** What `LoggedEvents.insert` writes; the seq and time come from the table and the clock. */
export interface NewEvent {
  readonly type: EventType;
  readonly data: Schema.Json;
  readonly key: Option.Option<string>;
}

/** The `events` table: the Event log's rows, numbered by `seq`. */
export class LoggedEvents extends Context.Service<
  LoggedEvents,
  {
    /** Appends the Event at the current time; `None` when its type and key are already logged. */
    readonly insert: (event: NewEvent) => Effect.Effect<Option.Option<LoggedEvent>>;
    /** Up to `limit` Events after `seq`, oldest first. */
    readonly after: (seq: EventCursor, limit: number) => Effect.Effect<ReadonlyArray<LoggedEvent>>;
    readonly latest: Effect.Effect<EventCursor>;
    /** Up to `limit` Events, newest first, only of `type` when given. */
    readonly newest: (options: {
      readonly type: Option.Option<EventType>;
      readonly limit: number;
    }) => Effect.Effect<ReadonlyArray<LoggedEvent>>;
    /** Deletes Events logged before `time` and returns how many it deleted. */
    readonly deleteBefore: (time: DateTime.Utc) => Effect.Effect<number>;
  }
>()("@caw/core/LoggedEvents") {
  static readonly layer = Layer.effect(
    LoggedEvents,
    Effect.gen(function* () {
      const db = yield* Database;

      return {
        insert: Effect.fn("LoggedEvents.insert")(function* (event: NewEvent) {
          const at = yield* Clock.currentTimeMillis;
          const dataJson = yield* encodeData(event.data).pipe(Effect.orDie);

          const rows = yield* db
            .insert(eventsTable)
            .values({ type: event.type, key: Option.getOrNull(event.key), dataJson, at })
            .onConflictDoNothing()
            .returning()
            .pipe(Effect.orDie);

          return yield* Option.match(Option.fromNullishOr(rows[0]), {
            onNone: () => Effect.succeedNone,
            onSome: (row) => Effect.asSome(toLogged(row)),
          });
        }),
        after: Effect.fn("LoggedEvents.after")(function* (seq: EventCursor, limit: number) {
          const rows = yield* db
            .select()
            .from(eventsTable)
            .where(gt(eventsTable.seq, seq))
            .orderBy(asc(eventsTable.seq))
            .limit(limit)
            .pipe(Effect.orDie);

          return yield* Effect.forEach(rows, toLogged);
        }),
        latest: Effect.gen(function* () {
          const [row] = yield* db
            .select({ seq: max(eventsTable.seq) })
            .from(eventsTable)
            .pipe(Effect.orDie);

          const seq = row?.seq ?? null;

          return seq === null ? 0 : EventSeq.make(seq);
        }),
        newest: Effect.fn("LoggedEvents.newest")(function* (options: {
          readonly type: Option.Option<EventType>;
          readonly limit: number;
        }) {
          const rows = yield* db
            .select()
            .from(eventsTable)
            .where(
              Option.match(options.type, {
                onNone: () => undefined,
                onSome: (type) => eq(eventsTable.type, type),
              }),
            )
            .orderBy(desc(eventsTable.seq))
            .limit(options.limit)
            .pipe(Effect.orDie);

          return yield* Effect.forEach(rows, toLogged);
        }),
        deleteBefore: Effect.fn("LoggedEvents.deleteBefore")(function* (time: DateTime.Utc) {
          const deleted = yield* db
            .delete(eventsTable)
            .where(lt(eventsTable.at, time.epochMilliseconds))
            .returning({ seq: eventsTable.seq })
            .pipe(Effect.orDie);

          return deleted.length;
        }),
      };
    }),
  );
}
