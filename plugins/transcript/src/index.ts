import { BunChildProcessSpawner, BunFileSystem, BunPath } from "@effect/platform-bun";
import { Effect, Layer, Option } from "effect";
import { PluginName } from "@gloaming/caw-plugin-sdk/ids";
import { Interceptor } from "@gloaming/caw-plugin-sdk/interceptors";
import { definePlugin, Caw } from "@gloaming/caw-plugin-sdk/plugin";
import { transcriptGuide } from "./guide.ts";
import { TranscriptSettings } from "./settings.ts";
import { recordTranscript } from "./transcript-recorder.ts";
import { TranscriptSql } from "./transcript-sql.ts";
import { transcriptNote } from "./transcript-note.ts";
import { TranscriptStore } from "./transcript-store.ts";
import { transcriptMigrations } from "./transcript-table.ts";
import { transcriptTools } from "./transcript-tools.ts";

const platform = Layer.mergeAll(
  BunChildProcessSpawner.layer.pipe(Layer.provide([BunFileSystem.layer, BunPath.layer])),
  BunFileSystem.layer,
);

const transcriptSql = TranscriptSql.layer.pipe(Layer.provide(platform));

const pluginLayer = (settings: TranscriptSettings) =>
  Layer.effectDiscard(
    Effect.gen(function* () {
      const caw = yield* Caw;
      const store = yield* TranscriptStore;
      const tools = yield* transcriptTools;

      yield* Effect.forEach(tools, caw.registerTool);
      yield* caw.registerInterceptor(
        Interceptor.SessionOpening({
          handle: ({ agent }) =>
            store.extent(agent.id).pipe(
              Effect.map((extent) => ({
                systemPrompt: Option.toArray(
                  Option.map(extent, (reach) => transcriptNote(reach, settings.recordWork)),
                ),
                tools: [],
                env: {},
              })),
            ),
        }),
      );
      yield* recordTranscript(settings.recordWork);
    }),
  ).pipe(Layer.provide([TranscriptStore.layer, transcriptSql]));

export default definePlugin({
  name: PluginName.make("transcript"),
  settings: TranscriptSettings,
  migrations: transcriptMigrations,
  guide: [transcriptGuide],
  events: [],
  skillDir: Option.none(),
  layer: pluginLayer,
});
