import { and, asc, desc, eq, gt, max } from "drizzle-orm";
import * as SqliteDrizzle from "drizzle-orm/effect-sqlite-bun";
import { Context, DateTime, Effect, Layer, Option, Schema, Semaphore } from "effect";
import type { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { ChannelMessageId } from "@gloaming/caw-plugin-sdk/ids";
import type { MessageRole } from "./web-message.ts";
import { WebMessage } from "./web-message.ts";
import { webMessagesTable } from "./web-messages-table.ts";

const decodeMessage = Schema.decodeUnknownEffect(WebMessage);

const toMessage = (row: typeof webMessagesTable.$inferSelect) =>
  decodeMessage({
    id: row.channelMessageId,
    agentId: row.agentId,
    seq: row.seq,
    role: row.role,
    text: row.text,
    at: DateTime.formatIso(DateTime.makeUnsafe(row.at)),
  }).pipe(Effect.orDie);

/** Each Agent's web chat, in `plugin_web_messages`. */
export class WebMessageStore extends Context.Service<
  WebMessageStore,
  {
    /** Stores a message as the Agent's next `seq`. */
    readonly append: (
      agentId: AgentId,
      role: MessageRole,
      text: string,
    ) => Effect.Effect<WebMessage>;
    /** Up to `limit` messages after `seq`, oldest first. */
    readonly after: (
      agentId: AgentId,
      seq: number,
      limit: number,
    ) => Effect.Effect<ReadonlyArray<WebMessage>>;
    /** The most recent `limit` messages, oldest first. */
    readonly latest: (agentId: AgentId, limit: number) => Effect.Effect<ReadonlyArray<WebMessage>>;
  }
>()("@caw/plugin-web/WebMessageStore") {
  static readonly layer = Layer.effect(
    WebMessageStore,
    Effect.gen(function* () {
      const db = yield* SqliteDrizzle.makeWithDefaults();
      // Reading the last `seq` and inserting the next one must not interleave.
      const appending = yield* Semaphore.make(1);

      const append = Effect.fn("WebMessageStore.append")(
        function* (agentId: AgentId, role: MessageRole, text: string) {
          const [last] = yield* db
            .select({ seq: max(webMessagesTable.seq) })
            .from(webMessagesTable)
            .where(eq(webMessagesTable.agentId, agentId));

          const seq = Option.getOrElse(Option.fromNullishOr(last?.seq), () => 0) + 1;
          const now = yield* DateTime.now;

          const message = new WebMessage({
            id: ChannelMessageId.make(`${agentId}:${seq}`),
            agentId,
            seq,
            role,
            text,
            at: now,
          });

          yield* db.insert(webMessagesTable).values({
            agentId,
            seq,
            role,
            text,
            at: DateTime.toEpochMillis(now),
            channelMessageId: message.id,
          });

          return message;
        },
        Effect.orDie,
        appending.withPermits(1),
      );

      const after = Effect.fn("WebMessageStore.after")(function* (
        agentId: AgentId,
        seq: number,
        limit: number,
      ) {
        const rows = yield* db
          .select()
          .from(webMessagesTable)
          .where(and(eq(webMessagesTable.agentId, agentId), gt(webMessagesTable.seq, seq)))
          .orderBy(asc(webMessagesTable.seq))
          .limit(limit)
          .pipe(Effect.orDie);

        return yield* Effect.forEach(rows, toMessage);
      });

      const latest = Effect.fn("WebMessageStore.latest")(function* (
        agentId: AgentId,
        limit: number,
      ) {
        const rows = yield* db
          .select()
          .from(webMessagesTable)
          .where(eq(webMessagesTable.agentId, agentId))
          .orderBy(desc(webMessagesTable.seq))
          .limit(limit)
          .pipe(Effect.orDie);

        return yield* Effect.forEach(rows.toReversed(), toMessage);
      });

      return { append, after, latest };
    }),
  );
}
