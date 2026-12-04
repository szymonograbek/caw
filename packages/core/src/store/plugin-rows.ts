import { PluginName } from "@gloaming/caw-plugin-sdk/ids";
import { and, asc, eq, max, notInArray } from "drizzle-orm";
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { Context, Effect, Layer, Option, Schema } from "effect";
import { Database } from "./database.ts";

const pluginsTable = sqliteTable("plugins", {
  name: text("name").primaryKey(),
  source: text("source").notNull(),
  version: text("version").notNull(),
  enabled: integer("enabled", { mode: "boolean" }).notNull(),
  order: integer("order").notNull(),
  settingsJson: text("settings_json").notNull().default("{}"),
});

/** One installed Plugin. `source` is `builtin` or what `caw plugin add` installed from. */
export class PluginRow extends Schema.Class<PluginRow, { readonly brand: unique symbol }>(
  "PluginRow",
)({
  name: PluginName,
  source: Schema.String,
  version: Schema.String,
  enabled: Schema.Boolean,
  order: Schema.Int,
  settings: Schema.fromJsonString(Schema.Json),
}) {}

export interface Builtin {
  readonly name: PluginName;
  readonly enabledByDefault: boolean;
}

const builtinSource = "builtin";

const decodeRow = Schema.decodeUnknownEffect(PluginRow);
const encodeSettings = Schema.encodeEffect(Schema.fromJsonString(Schema.Json));

/** The `plugins` table, in Plugin order. */
export class PluginRows extends Context.Service<
  PluginRows,
  {
    readonly list: Effect.Effect<ReadonlyArray<PluginRow>>;
    readonly get: (name: PluginName) => Effect.Effect<Option.Option<PluginRow>>;
    /**
     * Adds the Plugin last in order, with default settings and `enabled`. An
     * existing row is kept as it is, enabled flag included.
     */
    readonly add: (plugin: {
      readonly name: PluginName;
      readonly source: string;
      readonly version: string;
      readonly enabled: boolean;
    }) => Effect.Effect<void>;
    /**
     * Makes the built-in rows match `builtins`: adds the missing ones with
     * their default enabled flag, and removes rows of built-ins that no longer
     * ship. Rows already recorded keep their enabled flag, order and settings.
     */
    readonly syncBuiltins: (builtins: ReadonlyArray<Builtin>) => Effect.Effect<void>;
    readonly setEnabled: (name: PluginName, enabled: boolean) => Effect.Effect<void>;
    readonly setSettings: (name: PluginName, settings: Schema.Json) => Effect.Effect<void>;
    /** Gives each Plugin its position in `order`, which lists every Plugin. */
    readonly setOrder: (order: ReadonlyArray<PluginName>) => Effect.Effect<void>;
    readonly remove: (name: PluginName) => Effect.Effect<void>;
  }
>()("@caw/core/PluginRows") {
  static readonly layer = Layer.effect(
    PluginRows,
    Effect.gen(function* () {
      const db = yield* Database;

      const toRow = (row: typeof pluginsTable.$inferSelect) =>
        decodeRow({ ...row, settings: row.settingsJson }).pipe(Effect.orDie);

      const list = db
        .select()
        .from(pluginsTable)
        .orderBy(asc(pluginsTable.order))
        .pipe(Effect.orDie, Effect.flatMap(Effect.forEach(toRow)));

      const add = Effect.fn("PluginRows.add")(function* (plugin: {
        readonly name: PluginName;
        readonly source: string;
        readonly version: string;
        readonly enabled: boolean;
      }) {
        const [last] = yield* db.select({ order: max(pluginsTable.order) }).from(pluginsTable);

        const order = (last?.order ?? -1) + 1;

        yield* db
          .insert(pluginsTable)
          .values({ ...plugin, order })
          .onConflictDoNothing();
      }, Effect.orDie);

      return {
        list,
        get: Effect.fn("PluginRows.get")(function* (name: PluginName) {
          const rows = yield* db
            .select()
            .from(pluginsTable)
            .where(eq(pluginsTable.name, name))
            .pipe(Effect.orDie);

          return yield* Option.match(Option.fromNullishOr(rows[0]), {
            onNone: () => Effect.succeedNone,
            onSome: (row) => Effect.asSome(toRow(row)),
          });
        }),
        add,
        syncBuiltins: Effect.fn("PluginRows.syncBuiltins")(function* (
          builtins: ReadonlyArray<Builtin>,
        ) {
          const dropped = yield* db
            .delete(pluginsTable)
            .where(
              and(
                eq(pluginsTable.source, builtinSource),
                notInArray(
                  pluginsTable.name,
                  builtins.map((plugin) => plugin.name),
                ),
              ),
            )
            .returning({ name: pluginsTable.name });

          yield* Effect.forEach(dropped, ({ name }) =>
            Effect.logInfo("Removed a built-in Plugin that no longer ships").pipe(
              Effect.annotateLogs({ plugin: name }),
            ),
          );
          yield* Effect.forEach(builtins, (plugin) =>
            add({
              name: plugin.name,
              source: builtinSource,
              version: builtinSource,
              enabled: plugin.enabledByDefault,
            }),
          );
        }, Effect.orDie),
        setEnabled: Effect.fn("PluginRows.setEnabled")(function* (
          name: PluginName,
          enabled: boolean,
        ) {
          yield* db
            .update(pluginsTable)
            .set({ enabled })
            .where(eq(pluginsTable.name, name))
            .pipe(Effect.orDie);
        }),
        setSettings: Effect.fn("PluginRows.setSettings")(function* (
          name: PluginName,
          settings: Schema.Json,
        ) {
          const settingsJson = yield* encodeSettings(settings);

          yield* db.update(pluginsTable).set({ settingsJson }).where(eq(pluginsTable.name, name));
        }, Effect.orDie),
        setOrder: Effect.fn("PluginRows.setOrder")(function* (order: ReadonlyArray<PluginName>) {
          yield* Effect.forEach(order, (name, index) =>
            db.update(pluginsTable).set({ order: index }).where(eq(pluginsTable.name, name)),
          );
        }, Effect.orDie),
        remove: Effect.fn("PluginRows.remove")(function* (name: PluginName) {
          yield* db.delete(pluginsTable).where(eq(pluginsTable.name, name));
        }, Effect.orDie),
      };
    }),
  );
}
