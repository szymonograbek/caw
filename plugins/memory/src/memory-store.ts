import { and, asc, count, desc, eq, isNotNull, isNull, or } from "drizzle-orm";
import * as SqliteDrizzle from "drizzle-orm/effect-sqlite-bun";
import { Array, Context, DateTime, Effect, Layer, Option } from "effect";
import { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { memoriesTable } from "./memories-table.ts";
import type { MemoryId } from "./memory.ts";
import {
  maxBodyLength,
  maxTitleLength,
  Memory,
  MemoryId as MemoryIdSchema,
  MemoryNotFound,
  MemoryScope,
  MemoryScopeFull,
  memoriesPerScope,
  MemoryTooLong,
} from "./memory.ts";

type MemoryRow = typeof memoriesTable.$inferSelect;

const decodeRow = (row: MemoryRow): Memory =>
  new Memory({
    id: MemoryIdSchema.make(row.id),
    scope: Option.match(Option.fromNullishOr(row.agentId), {
      onNone: () => MemoryScope.cases.Global.make({}),
      onSome: (agentId) => MemoryScope.cases.Agent.make({ agentId: AgentId.make(agentId) }),
    }),
    title: row.title,
    body: row.body,
    pinned: row.pinned,
    createdAt: DateTime.makeUnsafe(row.createdAt),
    updatedAt: DateTime.makeUnsafe(row.updatedAt),
    lastUsedAt: DateTime.makeUnsafe(row.lastUsedAt),
  });

const scopeColumns = (scope: MemoryScope) =>
  MemoryScope.match(scope, {
    Global: () => ({ scope: "global" as const, agentId: null }),
    Agent: ({ agentId }) => ({ scope: "agent" as const, agentId }),
  });

const inScope = (scope: MemoryScope) =>
  MemoryScope.match(scope, {
    Global: () => isNull(memoriesTable.agentId),
    Agent: ({ agentId }) => eq(memoriesTable.agentId, agentId),
  });

/** What an Agent can see: global Memories and its own. */
const visibleTo = (agent: AgentId) =>
  or(isNull(memoriesTable.agentId), eq(memoriesTable.agentId, agent));

/** Global first, then by Agent, oldest first: a stable order for prompts and listings. */
const memoryOrder = [
  isNotNull(memoriesTable.agentId),
  asc(memoriesTable.agentId),
  asc(memoriesTable.createdAt),
  asc(memoriesTable.id),
];

const checkLength = (field: "title" | "body", text: string, max: number) =>
  text.length > max ? Effect.fail(new MemoryTooLong({ field, length: text.length })) : Effect.void;

export interface MemoryDraft {
  readonly title: string;
  readonly body: string;
  readonly pinned: boolean;
}

/** Fields left `None` keep their value. */
export interface MemoryChanges {
  readonly title: Option.Option<string>;
  readonly body: Option.Option<string>;
}

/** Memories in the core database. Each method acts on what `agent` can see. */
export class MemoryStore extends Context.Service<
  MemoryStore,
  {
    readonly save: (
      scope: MemoryScope,
      draft: MemoryDraft,
    ) => Effect.Effect<Memory, MemoryScopeFull | MemoryTooLong>;
    readonly update: (
      agent: AgentId,
      id: MemoryId,
      changes: MemoryChanges,
    ) => Effect.Effect<Memory, MemoryNotFound | MemoryTooLong>;
    readonly forget: (agent: AgentId, id: MemoryId) => Effect.Effect<void, MemoryNotFound>;
    /** Marks the Memory used, so `lastUsedAt` shows what the agent still relies on. */
    readonly read: (agent: AgentId, id: MemoryId) => Effect.Effect<Memory, MemoryNotFound>;
    readonly pin: (
      agent: AgentId,
      id: MemoryId,
      pinned: boolean,
    ) => Effect.Effect<Memory, MemoryNotFound>;
    readonly visible: (agent: AgentId) => Effect.Effect<ReadonlyArray<Memory>>;
    readonly pinned: (agent: AgentId) => Effect.Effect<ReadonlyArray<Memory>>;
    /** Unpinned Memories the Agent can see, most recently used first. */
    readonly unpinned: (agent: AgentId) => Effect.Effect<ReadonlyArray<Memory>>;
    readonly all: Effect.Effect<ReadonlyArray<Memory>>;
  }
>()("@caw/plugin-memory/MemoryStore") {
  static readonly layer = Layer.effect(
    MemoryStore,
    Effect.gen(function* () {
      const db = yield* SqliteDrizzle.makeWithDefaults();
      const nowMillis = Effect.map(DateTime.now, DateTime.toEpochMillis);

      const updateVisible = (agent: AgentId, id: MemoryId, set: Partial<Omit<MemoryRow, "id">>) =>
        db
          .update(memoriesTable)
          .set(set)
          .where(and(eq(memoriesTable.id, id), visibleTo(agent)))
          .returning()
          .pipe(
            Effect.orDie,
            Effect.flatMap((rows) =>
              Option.match(Array.head(rows), {
                onNone: () => Effect.fail(new MemoryNotFound({ id })),
                onSome: (row) => Effect.succeed(decodeRow(row)),
              }),
            ),
          );

      const save = Effect.fn("MemoryStore.save")(function* (
        scope: MemoryScope,
        draft: MemoryDraft,
      ) {
        yield* checkLength("title", draft.title, maxTitleLength);
        yield* checkLength("body", draft.body, maxBodyLength);

        const [counted] = yield* db
          .select({ total: count() })
          .from(memoriesTable)
          .where(inScope(scope))
          .pipe(Effect.orDie);

        if ((counted?.total ?? 0) >= memoriesPerScope) {
          return yield* new MemoryScopeFull({ scope });
        }

        const now = yield* nowMillis;

        const rows = yield* db
          .insert(memoriesTable)
          .values({
            ...scopeColumns(scope),
            ...draft,
            createdAt: now,
            updatedAt: now,
            lastUsedAt: now,
          })
          .returning()
          .pipe(Effect.orDie);

        return yield* Effect.fromOption(Array.head(rows)).pipe(Effect.orDie, Effect.map(decodeRow));
      });

      const update = Effect.fn("MemoryStore.update")(function* (
        agent: AgentId,
        id: MemoryId,
        changes: MemoryChanges,
      ) {
        yield* Effect.forEach(Option.toArray(changes.title), (title) =>
          checkLength("title", title, maxTitleLength),
        );
        yield* Effect.forEach(Option.toArray(changes.body), (body) =>
          checkLength("body", body, maxBodyLength),
        );

        const now = yield* nowMillis;

        return yield* updateVisible(agent, id, {
          ...Option.match(changes.title, { onNone: () => ({}), onSome: (title) => ({ title }) }),
          ...Option.match(changes.body, { onNone: () => ({}), onSome: (body) => ({ body }) }),
          updatedAt: now,
          lastUsedAt: now,
        });
      });

      const forget = Effect.fn("MemoryStore.forget")(function* (agent: AgentId, id: MemoryId) {
        const removed = yield* db
          .delete(memoriesTable)
          .where(and(eq(memoriesTable.id, id), visibleTo(agent)))
          .returning({ id: memoriesTable.id })
          .pipe(Effect.orDie);

        yield* removed.length === 0 ? Effect.fail(new MemoryNotFound({ id })) : Effect.void;
      });

      const read = Effect.fn("MemoryStore.read")(function* (agent: AgentId, id: MemoryId) {
        const now = yield* nowMillis;

        return yield* updateVisible(agent, id, { lastUsedAt: now });
      });

      const pin = Effect.fn("MemoryStore.pin")((agent: AgentId, id: MemoryId, pinned: boolean) =>
        updateVisible(agent, id, { pinned }),
      );

      const select = (where: ReturnType<typeof visibleTo>, order = memoryOrder) =>
        db
          .select()
          .from(memoriesTable)
          .where(where)
          .orderBy(...order)
          .pipe(Effect.orDie, Effect.map(Array.map(decodeRow)));

      const visible = Effect.fn("MemoryStore.visible")((agent: AgentId) =>
        select(visibleTo(agent)),
      );

      const pinned = Effect.fn("MemoryStore.pinned")((agent: AgentId) =>
        select(and(visibleTo(agent), eq(memoriesTable.pinned, true))),
      );

      const unpinned = Effect.fn("MemoryStore.unpinned")((agent: AgentId) =>
        select(and(visibleTo(agent), eq(memoriesTable.pinned, false)), [
          desc(memoriesTable.lastUsedAt),
          desc(memoriesTable.id),
        ]),
      );

      const all = select(undefined);

      return { save, update, forget, read, pin, visible, pinned, unpinned, all };
    }),
  );
}
