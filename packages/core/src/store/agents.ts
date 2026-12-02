import { Agent, AgentDescription } from "@gloaming/caw-plugin-sdk/agent";
import { AgentId, ProfileName } from "@gloaming/caw-plugin-sdk/ids";
import { asc, eq } from "drizzle-orm";
import { sqliteTable, text } from "drizzle-orm/sqlite-core";
import { Context, Effect, Layer, Option, Schema } from "effect";
import { Database } from "./database.ts";

const agentsTable = sqliteTable("agents", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  description: text("description"),
  profile: text("profile"),
});

const AgentRow = Schema.Struct({
  id: AgentId,
  name: Schema.NonEmptyString,
  description: Schema.OptionFromNullOr(AgentDescription),
  profile: Schema.OptionFromNullOr(ProfileName),
});

const decodeRow = Schema.decodeUnknownEffect(AgentRow);

const toAgent = (row: typeof agentsTable.$inferSelect) =>
  decodeRow(row).pipe(
    Effect.map((fields) => new Agent(fields)),
    Effect.orDie,
  );

/** The `agents` table: one row per Agent, whatever Conversations are bound to it. */
export class Agents extends Context.Service<
  Agents,
  {
    readonly get: (id: AgentId) => Effect.Effect<Option.Option<Agent>>;
    /** Every Agent, ordered by name. */
    readonly list: Effect.Effect<ReadonlyArray<Agent>>;
    readonly insert: (agent: Agent) => Effect.Effect<void>;
    readonly setName: (id: AgentId, name: Agent["name"]) => Effect.Effect<void>;
    readonly setDescription: (id: AgentId, description: AgentDescription) => Effect.Effect<void>;
    readonly setProfile: (id: AgentId, profile: Option.Option<ProfileName>) => Effect.Effect<void>;
  }
>()("@caw/core/Agents") {
  static readonly layer = Layer.effect(
    Agents,
    Effect.gen(function* () {
      const db = yield* Database;

      const update = (id: AgentId, values: Partial<typeof agentsTable.$inferInsert>) =>
        db.update(agentsTable).set(values).where(eq(agentsTable.id, id)).pipe(Effect.orDie);

      return {
        get: Effect.fn("Agents.get")(function* (id: AgentId) {
          const rows = yield* db
            .select()
            .from(agentsTable)
            .where(eq(agentsTable.id, id))
            .pipe(Effect.orDie);

          return yield* Option.match(Option.fromNullishOr(rows[0]), {
            onNone: () => Effect.succeedNone,
            onSome: (row) => Effect.asSome(toAgent(row)),
          });
        }),
        list: db
          .select()
          .from(agentsTable)
          .orderBy(asc(agentsTable.name))
          .pipe(
            Effect.orDie,
            Effect.flatMap((rows) => Effect.forEach(rows, toAgent)),
          ),
        insert: Effect.fn("Agents.insert")(function* (agent: Agent) {
          yield* db
            .insert(agentsTable)
            .values({
              id: agent.id,
              name: agent.name,
              description: Option.getOrNull(agent.description),
              profile: Option.getOrNull(agent.profile),
            })
            .pipe(Effect.orDie);
        }),
        setName: Effect.fn("Agents.setName")(function* (id: AgentId, name: Agent["name"]) {
          yield* update(id, { name });
        }),
        setDescription: Effect.fn("Agents.setDescription")(function* (
          id: AgentId,
          description: AgentDescription,
        ) {
          yield* update(id, { description });
        }),
        setProfile: Effect.fn("Agents.setProfile")(function* (
          id: AgentId,
          profile: Option.Option<ProfileName>,
        ) {
          yield* update(id, { profile: Option.getOrNull(profile) });
        }),
      };
    }),
  );
}
