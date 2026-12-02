import { Session, SessionOwner, SessionStatus } from "@gloaming/caw-plugin-sdk/conversation";
import { ResumeCursor } from "@gloaming/caw-plugin-sdk/harness";
import {
  AgentId,
  ConversationId,
  HarnessName,
  ProfileName,
  SessionId,
} from "@gloaming/caw-plugin-sdk/ids";
import { and, desc, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { Clock, Context, Effect, Layer, Option, Schema } from "effect";
import { Database } from "./database.ts";

const sessionsTable = sqliteTable("sessions", {
  id: text("id").primaryKey(),
  /** Set for a Conversation's Session; exactly one of this and `agentId` is. */
  conversationId: text("conversation_id"),
  /** Set for a Background Turn's Session. */
  agentId: text("agent_id"),
  harness: text("harness").notNull(),
  profile: text("profile").notNull(),
  status: text("status").notNull(),
  resumeCursorJson: text("resume_cursor_json"),
  runtimePayloadJson: text("runtime_payload_json"),
  forkedFromSessionId: text("forked_from_session_id"),
  lastSeenAt: integer("last_seen_at").notNull(),
});

const CursorJson = Schema.fromJsonString(ResumeCursor);

const SessionRow = Schema.Struct({
  id: SessionId,
  conversationId: Schema.OptionFromNullOr(ConversationId),
  agentId: Schema.OptionFromNullOr(AgentId),
  harness: HarnessName,
  profile: ProfileName,
  status: SessionStatus,
  forkedFromSessionId: Schema.OptionFromNullOr(SessionId),
  resumeCursorJson: Schema.OptionFromNullOr(CursorJson),
});

const decodeRow = Schema.decodeUnknownEffect(SessionRow);
const encodeCursor = Schema.encodeEffect(CursorJson);

/** A Session row with the Harness cursor it resumes from, once the Harness reported one. */
export interface StoredSession {
  readonly session: Session;
  readonly cursor: Option.Option<ResumeCursor>;
}

/** The table's CHECK sets exactly one of the two columns. */
const ownerOf = (fields: typeof SessionRow.Type): Effect.Effect<SessionOwner> =>
  Option.match(fields.conversationId, {
    onSome: (conversationId) =>
      Effect.succeed(SessionOwner.cases.Conversation.make({ conversationId })),
    onNone: () =>
      Option.match(fields.agentId, {
        onSome: (agentId) => Effect.succeed(SessionOwner.cases.Background.make({ agentId })),
        onNone: () => Effect.die(`Session ${fields.id} has no owner`),
      }),
  });

const toStored = (row: typeof sessionsTable.$inferSelect) =>
  decodeRow(row).pipe(
    Effect.orDie,
    Effect.flatMap((fields) =>
      Effect.map(ownerOf(fields), (owner): StoredSession => ({
        session: new Session({
          id: fields.id,
          owner,
          harness: fields.harness,
          profile: fields.profile,
          status: fields.status,
          forkedFrom: fields.forkedFromSessionId,
        }),
        cursor: fields.resumeCursorJson,
      })),
    ),
  );

const firstStored = (rows: ReadonlyArray<typeof sessionsTable.$inferSelect>) =>
  Option.match(Option.fromNullishOr(rows[0]), {
    onNone: () => Effect.succeedNone,
    onSome: (row) => Effect.asSome(toStored(row)),
  });

/**
 * The `sessions` table. A Conversation's current Session is its latest `live`
 * or `idle` row; a Background Turn's Session belongs to no Conversation.
 */
export class Sessions extends Context.Service<
  Sessions,
  {
    readonly insert: (session: Session) => Effect.Effect<void>;
    readonly get: (id: SessionId) => Effect.Effect<Option.Option<StoredSession>>;
    readonly current: (conversation: ConversationId) => Effect.Effect<Option.Option<StoredSession>>;
    readonly setStatus: (id: SessionId, status: SessionStatus) => Effect.Effect<void>;
    readonly saveCursor: (id: SessionId, cursor: ResumeCursor) => Effect.Effect<void>;
    /** Marks the Session as just used. */
    readonly touch: (id: SessionId) => Effect.Effect<void>;
    /**
     * After a crash no Session is live: a Conversation's resumes on its next
     * message, and a Background Turn's, which never resumes, is closed.
     */
    readonly idleAllLive: Effect.Effect<void>;
  }
>()("@caw/core/Sessions") {
  static readonly layer = Layer.effect(
    Sessions,
    Effect.gen(function* () {
      const db = yield* Database;

      const update = (id: SessionId, values: Partial<typeof sessionsTable.$inferInsert>) =>
        db.update(sessionsTable).set(values).where(eq(sessionsTable.id, id)).pipe(Effect.orDie);

      return {
        insert: Effect.fn("Sessions.insert")(function* (session: Session) {
          const now = yield* Clock.currentTimeMillis;

          yield* db
            .insert(sessionsTable)
            .values({
              id: session.id,
              ...SessionOwner.match(session.owner, {
                Conversation: ({ conversationId }) => ({ conversationId, agentId: null }),
                Background: ({ agentId }) => ({ conversationId: null, agentId }),
              }),
              harness: session.harness,
              profile: session.profile,
              status: session.status,
              forkedFromSessionId: Option.getOrNull(session.forkedFrom),
              lastSeenAt: now,
            })
            .pipe(Effect.orDie);
        }),
        get: Effect.fn("Sessions.get")(function* (id: SessionId) {
          const rows = yield* db
            .select()
            .from(sessionsTable)
            .where(eq(sessionsTable.id, id))
            .pipe(Effect.orDie);

          return yield* firstStored(rows);
        }),
        current: Effect.fn("Sessions.current")(function* (conversation: ConversationId) {
          const rows = yield* db
            .select()
            .from(sessionsTable)
            .where(
              and(
                eq(sessionsTable.conversationId, conversation),
                inArray(sessionsTable.status, ["live", "idle"]),
              ),
            )
            .orderBy(desc(sessionsTable.lastSeenAt))
            .limit(1)
            .pipe(Effect.orDie);

          return yield* firstStored(rows);
        }),
        setStatus: Effect.fn("Sessions.setStatus")(function* (
          id: SessionId,
          status: SessionStatus,
        ) {
          yield* update(id, { status });
        }),
        saveCursor: Effect.fn("Sessions.saveCursor")(function* (
          id: SessionId,
          cursor: ResumeCursor,
        ) {
          const resumeCursorJson = yield* encodeCursor(cursor).pipe(Effect.orDie);

          yield* update(id, { resumeCursorJson });
        }),
        touch: Effect.fn("Sessions.touch")(function* (id: SessionId) {
          const lastSeenAt = yield* Clock.currentTimeMillis;

          yield* update(id, { lastSeenAt });
        }),
        idleAllLive: Effect.all(
          [
            db
              .update(sessionsTable)
              .set({ status: "idle" })
              .where(
                and(eq(sessionsTable.status, "live"), isNotNull(sessionsTable.conversationId)),
              ),
            db
              .update(sessionsTable)
              .set({ status: "closed" })
              .where(and(eq(sessionsTable.status, "live"), isNull(sessionsTable.conversationId))),
          ],
          { discard: true },
        ).pipe(Effect.orDie),
      };
    }),
  );
}
