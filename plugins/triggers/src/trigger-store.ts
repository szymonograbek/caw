import { and, asc, count, eq, gte, max, sql } from "drizzle-orm";
import * as SqliteDrizzle from "drizzle-orm/effect-sqlite-bun";
import { Array, Context, DateTime, Effect, Layer, Match, Option, Schema } from "effect";
import type { EventSeq, EventType } from "@gloaming/caw-plugin-sdk/event-log";
import {
  EventSeq as EventSeqSchema,
  EventType as EventTypeSchema,
} from "@gloaming/caw-plugin-sdk/event-log";
import { AgentId, ConversationId } from "@gloaming/caw-plugin-sdk/ids";
import { Filter } from "./filter.ts";
import type { TriggerId } from "./trigger.ts";
import { randomTriggerId, Trigger, TriggerId as TriggerIdSchema } from "./trigger.ts";
import { firingsTable, triggersTable } from "./triggers-table.ts";

const FiltersJson = Schema.fromJsonString(Schema.Array(Filter));
const decodeFilters = Schema.decodeUnknownSync(FiltersJson);
const encodeFilters = Schema.encodeSync(FiltersJson);

const decodeRow = (row: typeof triggersTable.$inferSelect): Trigger =>
  new Trigger({
    id: TriggerIdSchema.make(row.id),
    agentId: AgentId.make(row.agentId),
    conversationId: ConversationId.make(row.conversationId),
    eventType: EventTypeSchema.make(row.eventType),
    filters: decodeFilters(row.filtersJson),
    condition: Option.fromNullishOr(row.condition),
    prompt: row.prompt,
    maxPerHour: row.maxPerHour,
    createdAt: DateTime.makeUnsafe(row.createdAt),
  });

/** A Trigger before the store gives it an id and its creation time. */
export type NewTrigger = Pick<
  Trigger,
  "agentId" | "conversationId" | "eventType" | "filters" | "condition" | "prompt" | "maxPerHour"
>;

/** A firing written before its delivery finished. */
export interface PendingFiring {
  readonly triggerId: TriggerId;
  readonly eventSeq: EventSeq;
  /** The condition's reason, delivered with the task. */
  readonly reason: Option.Option<string>;
}

/** How a Trigger has fired, for `caw trigger list` and the hourly limit. */
export interface Activity {
  readonly lastDeliveredAt: Option.Option<DateTime.Utc>;
  readonly deliveredSince: number;
}

/** What became of a Trigger's reaction to one Event. */
export type FiringOutcome =
  | { readonly status: "pending"; readonly reason: Option.Option<string> }
  | { readonly status: "delivered" }
  | { readonly status: "skipped"; readonly reason: string };

const reasonColumn = Match.type<FiringOutcome>().pipe(
  Match.discriminatorsExhaustive("status")({
    pending: (outcome) => Option.getOrNull(outcome.reason),
    skipped: (outcome) => outcome.reason,
    delivered: () => null,
  }),
);

const firingKey = (id: TriggerId, seq: EventSeq) =>
  and(eq(firingsTable.triggerId, id), eq(firingsTable.eventSeq, seq));

/** Triggers and their firings in the core database. */
export class TriggerStore extends Context.Service<
  TriggerStore,
  {
    readonly add: (trigger: NewTrigger) => Effect.Effect<Trigger>;
    /** In order of creation; one Conversation's, or all. */
    readonly list: (
      conversationId: Option.Option<ConversationId>,
    ) => Effect.Effect<ReadonlyArray<Trigger>>;
    readonly get: (id: TriggerId) => Effect.Effect<Option.Option<Trigger>>;
    /** The Triggers on an Event type, in order of creation. */
    readonly onType: (type: EventType) => Effect.Effect<ReadonlyArray<Trigger>>;
    /** Removes the Trigger and its firings; whether the Trigger existed. */
    readonly remove: (id: TriggerId) => Effect.Effect<boolean>;
    readonly hasFiring: (id: TriggerId, seq: EventSeq) => Effect.Effect<boolean>;
    /**
     * Writes the firing's outcome. Only a `pending` firing changes once
     * written, so writing an outcome again after a crash changes nothing.
     */
    readonly record: (
      id: TriggerId,
      seq: EventSeq,
      outcome: FiringOutcome,
      at: DateTime.Utc,
    ) => Effect.Effect<void>;
    readonly pending: Effect.Effect<ReadonlyArray<PendingFiring>>;
    /** Delivered firings: the last one, and how many since `since`. */
    readonly activity: (id: TriggerId, since: DateTime.Utc) => Effect.Effect<Activity>;
  }
>()("@caw/plugin-triggers/TriggerStore") {
  static readonly layer = Layer.effect(
    TriggerStore,
    Effect.gen(function* () {
      const db = yield* SqliteDrizzle.makeWithDefaults();
      // Ids are random, so the insert order breaks ties in `created_at`.
      const creationOrder = [asc(triggersTable.createdAt), asc(sql`rowid`)];

      const add = Effect.fn("TriggerStore.add")(function* (trigger: NewTrigger) {
        const id = yield* randomTriggerId;
        const now = yield* DateTime.now;

        const rows = yield* db
          .insert(triggersTable)
          .values({
            id,
            agentId: trigger.agentId,
            conversationId: trigger.conversationId,
            eventType: trigger.eventType,
            filtersJson: encodeFilters(trigger.filters),
            condition: Option.getOrNull(trigger.condition),
            prompt: trigger.prompt,
            maxPerHour: trigger.maxPerHour,
            createdAt: DateTime.toEpochMillis(now),
          })
          .returning();

        return yield* Effect.fromOption(Array.head(rows)).pipe(Effect.map(decodeRow));
      }, Effect.orDie);

      const select = (where: ReturnType<typeof eq> | undefined) =>
        db
          .select()
          .from(triggersTable)
          .where(where)
          .orderBy(...creationOrder)
          .pipe(Effect.orDie, Effect.map(Array.map(decodeRow)));

      const list = Effect.fn("TriggerStore.list")((conversationId: Option.Option<ConversationId>) =>
        select(
          Option.getOrUndefined(
            Option.map(conversationId, (id) => eq(triggersTable.conversationId, id)),
          ),
        ),
      );

      const get = Effect.fn("TriggerStore.get")((id: TriggerId) =>
        Effect.map(select(eq(triggersTable.id, id)), Array.head),
      );

      const onType = Effect.fn("TriggerStore.onType")((type: EventType) =>
        select(eq(triggersTable.eventType, type)),
      );

      const remove = Effect.fn("TriggerStore.remove")(function* (id: TriggerId) {
        // Firings first: a crash in between leaves a Trigger without history, never orphans.
        yield* db.delete(firingsTable).where(eq(firingsTable.triggerId, id));

        const removed = yield* db
          .delete(triggersTable)
          .where(eq(triggersTable.id, id))
          .returning({ id: triggersTable.id });

        return removed.length > 0;
      }, Effect.orDie);

      const hasFiring = Effect.fn("TriggerStore.hasFiring")(function* (
        id: TriggerId,
        seq: EventSeq,
      ) {
        const rows = yield* db
          .select({ status: firingsTable.status })
          .from(firingsTable)
          .where(firingKey(id, seq));

        return rows.length > 0;
      }, Effect.orDie);

      const record = Effect.fn("TriggerStore.record")(function* (
        id: TriggerId,
        seq: EventSeq,
        outcome: FiringOutcome,
        at: DateTime.Utc,
      ) {
        const status = outcome.status;
        const millis = DateTime.toEpochMillis(at);
        const reason = reasonColumn(outcome);

        yield* db
          .insert(firingsTable)
          .values({ triggerId: id, eventSeq: seq, status, reason, at: millis })
          .onConflictDoUpdate({
            target: [firingsTable.triggerId, firingsTable.eventSeq],
            // A delivered firing keeps the condition's reason from its pending row.
            set: status === "delivered" ? { status, at: millis } : { status, reason, at: millis },
            setWhere: eq(firingsTable.status, "pending"),
          });
      }, Effect.orDie);

      const pending = db
        .select()
        .from(firingsTable)
        .where(eq(firingsTable.status, "pending"))
        .orderBy(asc(firingsTable.eventSeq))
        .pipe(
          Effect.orDie,
          Effect.map(
            Array.map((row): PendingFiring => ({
              triggerId: TriggerIdSchema.make(row.triggerId),
              eventSeq: EventSeqSchema.make(row.eventSeq),
              reason: Option.fromNullishOr(row.reason),
            })),
          ),
        );

      const activity = Effect.fn("TriggerStore.activity")(function* (
        id: TriggerId,
        since: DateTime.Utc,
      ) {
        const delivered = and(eq(firingsTable.triggerId, id), eq(firingsTable.status, "delivered"));

        const [last, recent] = yield* Effect.all([
          db
            .select({ at: max(firingsTable.at) })
            .from(firingsTable)
            .where(delivered),
          db
            .select({ n: count() })
            .from(firingsTable)
            .where(and(delivered, gte(firingsTable.at, DateTime.toEpochMillis(since)))),
        ]);

        return {
          lastDeliveredAt: Option.map(
            Option.flatMap(Array.head(last), (row) => Option.fromNullishOr(row.at)),
            DateTime.makeUnsafe,
          ),
          deliveredSince: Option.match(Array.head(recent), {
            onNone: () => 0,
            onSome: (row) => row.n,
          }),
        };
      }, Effect.orDie);

      return { add, list, get, onType, remove, hasFiring, record, pending, activity };
    }),
  );
}
