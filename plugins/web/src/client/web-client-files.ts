import * as NodePath from "node:path";
import { Context, Effect, Layer, Option } from "effect";

/**
 * Where the built web client is. From source this module is a `.ts` file in
 * the repository, and the client is `bun run build:web`'s output. The compiled
 * binary and the npm bundle are each one bundled file, and their builds put the
 * client in `web-client/` beside it: on disk for the npm package, and in the
 * binary's virtual `/$bunfs/root` for the binary (`bun build --asset`).
 */
const clientRoot = import.meta.filename.endsWith(".ts")
  ? NodePath.join(import.meta.dirname, "../../../../packages/web/dist")
  : NodePath.join(import.meta.dirname, "web-client");

/** The web client's build, as the daemon serves it. */
export class WebClientFiles extends Context.Service<
  WebClientFiles,
  {
    /**
     * The file at `path` in the build, such as `index.html` or
     * `assets/index-abc.js`, typed by its extension; none when the build has
     * no such file, or there is no build. `path` holds no `..` segment.
     */
    readonly file: (path: string) => Effect.Effect<Option.Option<Blob>>;
  }
>()("@caw/plugin-web/WebClientFiles") {
  /** Reads the build each time, so a new `bun run build:web` shows on the next reload. */
  static readonly layer = Layer.succeed(WebClientFiles, {
    file: (path) => {
      const file = Bun.file(NodePath.join(clientRoot, path));

      return Effect.map(
        Effect.promise(() => file.exists()),
        (exists) => (exists ? Option.some<Blob>(file) : Option.none()),
      );
    },
  });

  /** A build made of `files`, by path, for tests. */
  static readonly fromFiles = (files: Readonly<Record<string, Blob>>) => {
    const byPath = new Map(Object.entries(files));

    return Layer.succeed(WebClientFiles, {
      file: (path) => Effect.succeed(Option.fromNullishOr(byPath.get(path))),
    });
  };
}
