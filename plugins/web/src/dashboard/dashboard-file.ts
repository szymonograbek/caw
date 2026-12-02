import { PluginContext } from "@gloaming/caw-plugin-sdk/plugin";
import { Context, Effect, FileSystem, Layer, Path, PubSub, Stream } from "effect";
import { WorkspaceEvent } from "../workspace/page.ts";
import { DashboardView } from "./dashboard-node.ts";
import { readDashboard } from "./dashboard-reader.ts";

const FILE_NAME = "dashboard.oui";

/**
 * The Dashboard the Main Agent writes in OpenUI Lang to
 * `<dataDir>/dashboard.oui`, read on every request so it is always current.
 */
export class DashboardFile extends Context.Service<
  DashboardFile,
  {
    /** The file's absolute path. */
    readonly path: string;
    /** The file as a typed tree: `Empty` while it is missing or blank. */
    readonly view: Effect.Effect<DashboardView>;
    /** `ChangedDashboard` whenever the file is written or removed. */
    readonly changes: Stream.Stream<WorkspaceEvent>;
  }
>()("@caw/plugin-web/DashboardFile") {
  static readonly layer = Layer.effect(
    DashboardFile,
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const plugin = yield* PluginContext;
      const file = path.join(plugin.dataDir, FILE_NAME);
      const feed = yield* PubSub.unbounded<WorkspaceEvent>();

      // A data directory Caw cannot create leaves the web workspace nothing to do.
      yield* Effect.orDie(fs.makeDirectory(plugin.dataDir, { recursive: true }));

      const source = fs.readFileString(file).pipe(
        Effect.catchReason(
          "PlatformError",
          "NotFound",
          () => Effect.succeed(""),
          (_, error) => Effect.die(error),
        ),
      );

      const view = Effect.flatMap(source, (text) =>
        // The parser is third-party code: a throw is a problem in the file, not a crash.
        Effect.try({ try: () => readDashboard(text), catch: String }).pipe(
          Effect.catch((error) =>
            Effect.succeed(
              DashboardView.cases.Invalid.make({ problems: [`The parser failed: ${error}`] }),
            ),
          ),
        ),
      ).pipe(Effect.withSpan("DashboardFile.view"));

      // Watch the directory: writing the file with a rename replaces it, which ends a watch on the file.
      yield* fs.watch(plugin.dataDir).pipe(
        Stream.filter((event) => path.basename(event.path) === FILE_NAME),
        Stream.runForEach(() =>
          PubSub.publish(feed, WorkspaceEvent.cases.ChangedDashboard.make({})),
        ),
        Effect.catchTag("PlatformError", (error) =>
          Effect.logWarning("Stopped watching the Dashboard").pipe(
            Effect.annotateLogs({ file, error: error.message }),
          ),
        ),
        Effect.forkScoped,
      );

      return { path: file, view, changes: Stream.fromPubSub(feed) };
    }),
  );
}
