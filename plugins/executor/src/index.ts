import { BunChildProcessSpawner, BunFileSystem, BunPath } from "@effect/platform-bun";
import { PluginName } from "@gloaming/caw-plugin-sdk/ids";
import { definePlugin } from "@gloaming/caw-plugin-sdk/plugin";
import { Layer, Option } from "effect";
import { Executor } from "./executor.ts";
import { executorGuide } from "./guide.ts";
import { watchesLayer } from "./watches-layer.ts";
import { ExecutorSettings } from "./settings.ts";
import { executorMigrations } from "./watches-table.ts";

const spawner = BunChildProcessSpawner.layer.pipe(
  Layer.provide([BunFileSystem.layer, BunPath.layer]),
);

const executorCli = (settings: ExecutorSettings) =>
  Executor.layer(settings.command).pipe(Layer.provide(spawner));

export default definePlugin({
  name: PluginName.make("executor"),
  settings: ExecutorSettings,
  migrations: executorMigrations,
  guide: [executorGuide],
  // A Watch's Events are named after the Watch, so they are not known up
  // front; `caw executor watch list` shows each Watch's Event type.
  events: [],
  skillDir: Option.none(),
  layer: (settings) => watchesLayer(executorCli(settings)),
});
