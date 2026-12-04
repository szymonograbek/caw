import * as Migrator from "@effect/sql-sqlite-bun/SqliteMigrator";
import type { Migration } from "@gloaming/caw-plugin-sdk/plugin";
import type { PluginName } from "@gloaming/caw-plugin-sdk/ids";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

const initial = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  yield* sql`CREATE TABLE conversations (
    id TEXT PRIMARY KEY,
    channel TEXT NOT NULL,
    external_id TEXT NOT NULL,
    parent_id TEXT REFERENCES conversations (id),
    reply_mode TEXT NOT NULL CHECK (reply_mode IN ('threaded', 'inline')),
    profile TEXT,
    settings_json TEXT NOT NULL DEFAULT '{}',
    UNIQUE (channel, external_id)
  )`;
  yield* sql`CREATE TABLE sessions (
    id TEXT PRIMARY KEY,
    conversation_id TEXT NOT NULL REFERENCES conversations (id),
    harness TEXT NOT NULL,
    profile TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('live', 'idle', 'lost', 'closed')),
    resume_cursor_json TEXT,
    runtime_payload_json TEXT,
    forked_from_session_id TEXT REFERENCES sessions (id),
    last_seen_at INTEGER NOT NULL
  )`;
  yield* sql`CREATE INDEX sessions_by_conversation ON sessions (conversation_id, last_seen_at)`;
  yield* sql`CREATE TABLE message_map (
    channel_message_id TEXT NOT NULL,
    conversation_id TEXT NOT NULL REFERENCES conversations (id),
    session_id TEXT REFERENCES sessions (id),
    PRIMARY KEY (channel_message_id, conversation_id)
  )`;
  yield* sql`CREATE TABLE plugins (
    name TEXT PRIMARY KEY,
    source TEXT NOT NULL,
    version TEXT NOT NULL,
    enabled INTEGER NOT NULL,
    "order" INTEGER NOT NULL,
    settings_json TEXT NOT NULL DEFAULT '{}'
  )`;
  yield* sql`CREATE TABLE plugin_kv (
    plugin TEXT NOT NULL REFERENCES plugins (name) ON DELETE CASCADE,
    key TEXT NOT NULL,
    value_json TEXT NOT NULL,
    PRIMARY KEY (plugin, key)
  )`;
});

/**
 * Moves the Workspace and profile from the top-level Conversation to an Agent
 * with the same id, and binds every Conversation to one. Threads take their
 * parent's Agent. sqlite cannot add a required foreign key column, so
 * `conversations` is rebuilt; this needs foreign keys off, which `storeLayer`
 * guarantees while core migrations run.
 */
const agents = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  yield* sql`CREATE TABLE agents (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL CHECK (name <> ''),
    profile TEXT
  )`;
  yield* sql`INSERT INTO agents (id, name, profile)
    SELECT id, channel || ' ' || external_id, profile FROM conversations WHERE parent_id IS NULL`;
  yield* sql`CREATE TABLE conversations_new (
    id TEXT PRIMARY KEY,
    channel TEXT NOT NULL,
    external_id TEXT NOT NULL,
    parent_id TEXT REFERENCES conversations (id),
    agent_id TEXT NOT NULL REFERENCES agents (id),
    reply_mode TEXT NOT NULL CHECK (reply_mode IN ('threaded', 'inline')),
    settings_json TEXT NOT NULL DEFAULT '{}',
    UNIQUE (channel, external_id)
  )`;
  yield* sql`INSERT INTO conversations_new
      (id, channel, external_id, parent_id, agent_id, reply_mode, settings_json)
    SELECT id, channel, external_id, parent_id, COALESCE(parent_id, id), reply_mode, settings_json
    FROM conversations`;
  yield* sql`DROP TABLE conversations`;
  yield* sql`ALTER TABLE conversations_new RENAME TO conversations`;

  const violations = yield* sql`PRAGMA foreign_key_check`;

  return yield* violations.length === 0
    ? Effect.void
    : Effect.die(`Migration 2_agents broke foreign keys: ${violations.length} rows`);
});

/**
 * Gives every Session an owner: a Conversation or, for a Background Turn, an
 * Agent. Exactly one of the two columns is set, so a Background Turn's
 * Session can never be a Conversation's current one. Rebuilt like
 * `conversations` in `2_agents`, with foreign keys off.
 */
const sessionOwners = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  yield* sql`CREATE TABLE sessions_new (
    id TEXT PRIMARY KEY,
    conversation_id TEXT REFERENCES conversations (id),
    agent_id TEXT REFERENCES agents (id),
    harness TEXT NOT NULL,
    profile TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('live', 'idle', 'lost', 'closed')),
    resume_cursor_json TEXT,
    runtime_payload_json TEXT,
    forked_from_session_id TEXT REFERENCES sessions (id),
    last_seen_at INTEGER NOT NULL,
    CHECK ((conversation_id IS NULL) <> (agent_id IS NULL))
  )`;
  yield* sql`INSERT INTO sessions_new
      (id, conversation_id, agent_id, harness, profile, status, resume_cursor_json,
       runtime_payload_json, forked_from_session_id, last_seen_at)
    SELECT id, conversation_id, NULL, harness, profile, status, resume_cursor_json,
       runtime_payload_json, forked_from_session_id, last_seen_at
    FROM sessions`;
  yield* sql`DROP TABLE sessions`;
  yield* sql`ALTER TABLE sessions_new RENAME TO sessions`;
  yield* sql`CREATE INDEX sessions_by_conversation ON sessions (conversation_id, last_seen_at)`;

  const violations = yield* sql`PRAGMA foreign_key_check`;

  return yield* violations.length === 0
    ? Effect.void
    : Effect.die(`Migration 3_session_owners broke foreign keys: ${violations.length} rows`);
});

/**
 * Adds each Agent's optional one-line description. The column is added only
 * when missing, so the migration also finishes on a database where an
 * interrupted run added it but was not recorded.
 */
const agentDescriptions = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const existing = yield* sql`SELECT 1 FROM pragma_table_info('agents') WHERE name = 'description'`;

  if (existing.length > 0) {
    return;
  }

  yield* sql`ALTER TABLE agents ADD COLUMN description TEXT`;
});

/**
 * The Event log. `AUTOINCREMENT` keeps a seq from being reused after
 * retention deletes the newest rows, so a reader's cursor stays meaningful.
 * sqlite treats NULL keys as distinct, so only keyed Events are deduplicated.
 */
const events = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  yield* sql`CREATE TABLE IF NOT EXISTS events (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    type TEXT NOT NULL,
    key TEXT,
    data_json TEXT NOT NULL,
    at INTEGER NOT NULL
  )`;
  yield* sql`CREATE UNIQUE INDEX IF NOT EXISTS events_by_type_key ON events (type, key)`;
  yield* sql`CREATE INDEX IF NOT EXISTS events_by_type ON events (type, seq)`;
  yield* sql`CREATE INDEX IF NOT EXISTS events_by_at ON events (at)`;
});

/** Core's numbered migrations, keyed `<id>_<name>`. */
export const coreMigrations = {
  "1_initial": initial,
  "2_agents": agents,
  "3_session_owners": sessionOwners,
  "4_agent_descriptions": agentDescriptions,
  "5_events": events,
};

/** Runs core's pending migrations; the Migrator records each in `effect_sql_migrations`. */
export const runCoreMigrations = Migrator.run({ loader: Migrator.fromRecord(coreMigrations) });

/** Runs a Plugin's migrations, recorded in its own `plugin_<name>_migrations` table. */
export const runPluginMigrations = (plugin: PluginName, migrations: ReadonlyArray<Migration>) =>
  Migrator.run({
    loader: Effect.succeed(
      migrations.map(
        (migration) => [migration.id, migration.name, Effect.succeed(migration.run)] as const,
      ),
    ),
    table: `plugin_${plugin}_migrations`,
  });
