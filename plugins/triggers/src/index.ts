import { Effect, Layer, Option, Schema } from "effect";
import { PluginName } from "@gloaming/caw-plugin-sdk/ids";
import { definePlugin, Caw } from "@gloaming/caw-plugin-sdk/plugin";
import { BackgroundFirings } from "./background-firings.ts";
import { triggersGuide } from "./guide.ts";
import { triggerCommand } from "./trigger-command.ts";
import { TriggerStore } from "./trigger-store.ts";
import { Triggers } from "./triggers.ts";
import { triggersMigrations } from "./triggers-table.ts";

const backgroundFiringsLayer = BackgroundFirings.layer.pipe(Layer.provideMerge(TriggerStore.layer));

const triggersLayer = Triggers.layer.pipe(Layer.provideMerge(backgroundFiringsLayer));

const pluginLayer = Layer.effectDiscard(
  Effect.gen(function* () {
    const caw = yield* Caw;
    const command = yield* triggerCommand;

    yield* caw.registerCliCommand(command);
  }),
).pipe(Layer.provide(triggersLayer));

export default definePlugin({
  name: PluginName.make("triggers"),
  settings: Schema.Struct({}),
  migrations: triggersMigrations,
  guide: [triggersGuide],
  events: [],
  skillDir: Option.none(),
  layer: () => pluginLayer,
});
