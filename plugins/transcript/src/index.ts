import { Effect, Layer, Option, Schema } from "effect";
import { PluginName } from "@gloaming/caw-plugin-sdk/ids";
import { definePlugin, Caw } from "@gloaming/caw-plugin-sdk/plugin";
import { transcriptGuide } from "./guide.ts";
import { recordTranscript } from "./transcript-recorder.ts";
import { TranscriptStore } from "./transcript-store.ts";
import { transcriptMigrations } from "./transcript-table.ts";
import { transcriptTools } from "./transcript-tools.ts";

const pluginLayer = Layer.effectDiscard(
  Effect.gen(function* () {
    const caw = yield* Caw;
    const tools = yield* transcriptTools;

    yield* Effect.forEach(tools, caw.registerTool);
    yield* recordTranscript;
  }),
).pipe(Layer.provide(TranscriptStore.layer));

export default definePlugin({
  name: PluginName.make("transcript"),
  settings: Schema.Struct({}),
  migrations: transcriptMigrations,
  guide: [transcriptGuide],
  events: [],
  skillDir: Option.none(),
  layer: () => pluginLayer,
});
