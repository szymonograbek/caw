import * as NodePath from "node:path";
import { SqliteClient } from "@effect/sql-sqlite-bun";
import * as Migrator from "@effect/sql-sqlite-bun/SqliteMigrator";
import { describe, expect, it } from "@effect/vitest";
import { Agent, AgentDescription } from "@gloaming/caw-plugin-sdk/agent";
import { Conversation, SessionOwner } from "@gloaming/caw-plugin-sdk/conversation";
import {
  AgentId,
  ChannelName,
  ConversationId,
  ExternalConversationId,
  ProfileName,
  SessionId,
} from "@gloaming/caw-plugin-sdk/ids";
import { Effect, Layer, Option } from "effect";
import { SqlClient } from "effect/sql";
import { temporaryHome } from "../testing/test-daemon.ts";
import { Agents } from "./agents.ts";
import { Conversations } from "./conversations.ts";
import { storeLayer } from "./database.ts";
import { coreMigrations } from "./migrations.ts";
import { Sessions } from "./sessions.ts";

const store = (filename: string) =>
  Layer.mergeAll(Agents.layer, Conversations.layer, Sessions.layer).pipe(
    Layer.provideMerge(storeLayer(filename)),
  );

const agent = new Agent({
  id: AgentId.make("c1"),
  name: "fake room",
  description: Option.none(),
  profile: Option.none(),
});

const conversation = new Conversation({
  id: ConversationId.make("c1"),
  channel: ChannelName.make("fake"),
  externalId: ExternalConversationId.make("room"),
  parentId: Option.none(),
  agentId: agent.id,
  replyMode: "threaded",
});

/** A database as migration `1_initial` left it: a Room with a thread, and a DM with a profile. */
const seedBeforeAgents = (filename: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;

    yield* Migrator.run({
      loader: Migrator.fromRecord({ "1_initial": coreMigrations["1_initial"] }),
    });
    yield* sql`PRAGMA foreign_keys = ON`;
    yield* sql`INSERT INTO conversations (id, channel, external_id, parent_id, reply_mode, profile)
      VALUES ('room', 'discord', 'r-1', NULL, 'threaded', NULL),
             ('thread', 'discord', 't-1', 'room', 'inline', NULL),
             ('dm', 'discord', 'd-1', NULL, 'inline', 'work')`;
    yield* sql`INSERT INTO sessions (id, conversation_id, harness, profile, status, last_seen_at)
      VALUES ('s-thread', 'thread', 'claude', 'default', 'idle', 1),
             ('s-dm', 'dm', 'claude', 'work', 'idle', 2)`;
    yield* sql`INSERT INTO message_map (channel_message_id, conversation_id, session_id)
      VALUES ('m-1', 'thread', 's-thread'), ('m-2', 'dm', 's-dm')`;
  }).pipe(Effect.provide(SqliteClient.layer({ filename })), Effect.orDie);

const agentIdOf = (found: Option.Option<Conversation>) =>
  Option.map(found, (bound) => bound.agentId);

/** Everything migration `2_agents` must produce or keep. */
const snapshot = (filename: string) =>
  Effect.gen(function* () {
    const agents = yield* Agents;
    const conversations = yield* Conversations;
    const sql = yield* SqlClient.SqlClient;

    return {
      agents: yield* agents.list,
      conversations: yield* Effect.forEach(["room", "thread", "dm"], (id) =>
        conversations.get(ConversationId.make(id)),
      ),
      sessions: yield* sql`SELECT id, conversation_id FROM sessions ORDER BY id`,
      messages: yield* sql`SELECT * FROM message_map ORDER BY channel_message_id`,
      applied: yield* sql`SELECT migration_id FROM effect_sql_migrations ORDER BY migration_id`,
      foreignKeys: yield* sql`PRAGMA foreign_keys`,
      violations: yield* sql`PRAGMA foreign_key_check`,
    };
  }).pipe(Effect.provide(store(filename)));

describe("core migrations", () => {
  it.effect("run once and keep the data when the database is reused", () =>
    Effect.gen(function* () {
      const home = yield* temporaryHome;
      const filename = NodePath.join(home, "caw.db");

      yield* Effect.gen(function* () {
        yield* Agents.use((agents) => agents.insert(agent));
        yield* Conversations.use((conversations) => conversations.insert(conversation));
      }).pipe(Effect.provide(store(filename)));

      const after = yield* snapshot(filename);

      const found = yield* Conversations.use((conversations) =>
        conversations.get(conversation.id),
      ).pipe(Effect.provide(store(filename)));

      expect(after.agents).toEqual([agent]);
      expect(found).toEqual(Option.some(conversation));
      expect(after.applied).toEqual([
        { migration_id: 1 },
        { migration_id: 2 },
        { migration_id: 3 },
        { migration_id: 4 },
        { migration_id: 5 },
      ]);
      expect(after.foreignKeys).toEqual([{ foreign_keys: 1 }]);
    }).pipe(Effect.scoped),
  );

  it.effect("give each top-level Conversation an Agent with its id and profile", () =>
    Effect.gen(function* () {
      const home = yield* temporaryHome;
      const filename = NodePath.join(home, "caw.db");

      yield* seedBeforeAgents(filename);

      const migrated = yield* snapshot(filename);

      expect(migrated.agents).toEqual([
        new Agent({
          id: AgentId.make("dm"),
          name: "discord d-1",
          description: Option.none(),
          profile: Option.some(ProfileName.make("work")),
        }),
        new Agent({
          id: AgentId.make("room"),
          name: "discord r-1",
          description: Option.none(),
          profile: Option.none(),
        }),
      ]);
      expect(migrated.conversations.map(agentIdOf)).toEqual(
        ["room", "room", "dm"].map((id) => Option.some(AgentId.make(id))),
      );
      expect(Option.map(migrated.conversations[1] ?? Option.none(), (c) => c.parentId)).toEqual(
        Option.some(Option.some(ConversationId.make("room"))),
      );
      expect(migrated.sessions).toEqual([
        { id: "s-dm", conversation_id: "dm" },
        { id: "s-thread", conversation_id: "thread" },
      ]);
      expect(migrated.messages).toEqual([
        { channel_message_id: "m-1", conversation_id: "thread", session_id: "s-thread" },
        { channel_message_id: "m-2", conversation_id: "dm", session_id: "s-dm" },
      ]);
      expect(migrated.applied).toEqual([
        { migration_id: 1 },
        { migration_id: 2 },
        { migration_id: 3 },
        { migration_id: 4 },
        { migration_id: 5 },
      ]);
      expect(migrated.foreignKeys).toEqual([{ foreign_keys: 1 }]);
      expect(migrated.violations).toEqual([]);

      // Opening the database again runs nothing and changes nothing.
      expect(yield* snapshot(filename)).toEqual(migrated);
    }).pipe(Effect.scoped),
  );

  it.effect("keep every Session as its Conversation's, and allow exactly one owner per row", () =>
    Effect.gen(function* () {
      const home = yield* temporaryHome;
      const filename = NodePath.join(home, "caw.db");

      yield* seedBeforeAgents(filename);

      yield* Effect.gen(function* () {
        const sessions = yield* Sessions;
        const sql = yield* SqlClient.SqlClient;

        const owners = yield* Effect.forEach(["s-thread", "s-dm"], (id) =>
          Effect.map(
            sessions.get(SessionId.make(id)),
            Option.map((stored) => [stored.session.owner, stored.session.status]),
          ),
        );

        expect(owners).toEqual([
          Option.some([
            SessionOwner.cases.Conversation.make({ conversationId: ConversationId.make("thread") }),
            "idle",
          ]),
          Option.some([
            SessionOwner.cases.Conversation.make({ conversationId: ConversationId.make("dm") }),
            "idle",
          ]),
        ]);

        const insert = (id: string, conversationId: string | null, agentId: string | null) =>
          sql`INSERT INTO sessions (id, conversation_id, agent_id, harness, profile, status, last_seen_at)
            VALUES (${id}, ${conversationId}, ${agentId}, 'claude', 'default', 'closed', 3)`;

        const neither = yield* Effect.flip(insert("s-neither", null, null));
        const both = yield* Effect.flip(insert("s-both", "dm", "dm"));

        expect(String(neither.reason.cause)).toContain("CHECK constraint failed");
        expect(String(both.reason.cause)).toContain("CHECK constraint failed");

        yield* insert("s-background", null, "dm");

        expect(
          Option.map(
            yield* sessions.get(SessionId.make("s-background")),
            (stored) => stored.session.owner,
          ),
        ).toEqual(Option.some(SessionOwner.cases.Background.make({ agentId: AgentId.make("dm") })));
        expect(yield* sessions.current(ConversationId.make("dm"))).toEqual(
          yield* sessions.get(SessionId.make("s-dm")),
        );
      }).pipe(Effect.provide(store(filename)));
    }).pipe(Effect.scoped),
  );

  it.effect("add the Agent description column once, even when a run before was not recorded", () =>
    Effect.gen(function* () {
      const home = yield* temporaryHome;
      const filename = NodePath.join(home, "caw.db");
      const description = AgentDescription.make("Finds papers on GPUs");

      yield* Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;

        yield* Migrator.run({
          loader: Migrator.fromRecord({
            "1_initial": coreMigrations["1_initial"],
            "2_agents": coreMigrations["2_agents"],
            "3_session_owners": coreMigrations["3_session_owners"],
          }),
        });
        yield* sql`INSERT INTO agents (id, name, profile) VALUES ('old', 'Old agent', NULL)`;
        // A run that added the column and stopped before the Migrator recorded it.
        yield* coreMigrations["4_agent_descriptions"];
      }).pipe(Effect.provide(SqliteClient.layer({ filename })), Effect.orDie);

      const read = Effect.gen(function* () {
        const agents = yield* Agents;

        yield* coreMigrations["4_agent_descriptions"];

        return yield* agents.list;
      }).pipe(Effect.provide(store(filename)));

      expect(yield* read).toEqual([
        new Agent({
          id: AgentId.make("old"),
          name: "Old agent",
          description: Option.none(),
          profile: Option.none(),
        }),
      ]);

      yield* Agents.use((agents) => agents.setDescription(AgentId.make("old"), description)).pipe(
        Effect.provide(store(filename)),
      );

      expect((yield* read).map((stored) => stored.description)).toEqual([Option.some(description)]);
    }).pipe(Effect.scoped),
  );
});
