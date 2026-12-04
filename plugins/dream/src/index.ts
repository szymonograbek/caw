import { PluginName } from "@gloaming/caw-plugin-sdk/ids";
import { Caw, definePlugin } from "@gloaming/caw-plugin-sdk/plugin";
import { Duration, Effect, Layer, Option } from "effect";
import { trackActivity } from "./dream-activity.ts";
import { dreamCommand } from "./dream-command.ts";
import { scheduleDreams } from "./dream-schedule.ts";
import { Dreamer } from "./dreamer.ts";
import { dreamGuide } from "./guide.ts";
import { DreamSettings } from "./settings.ts";

const pluginLayer = (settings: DreamSettings) =>
  Layer.effectDiscard(
    Effect.gen(function* () {
      const caw = yield* Caw;

      const command = yield* dreamCommand;

      yield* caw.registerCliCommand(command);
      yield* trackActivity;

      if (settings.enabled) {
        yield* scheduleDreams(Duration.hours(settings.everyHours));
      }
    }),
  ).pipe(Layer.provide(Dreamer.layer));

export default definePlugin({
  name: PluginName.make("dream"),
  settings: DreamSettings,
  migrations: [],
  guide: [dreamGuide],
  events: [],
  skillDir: Option.none(),
  layer: pluginLayer,
});
