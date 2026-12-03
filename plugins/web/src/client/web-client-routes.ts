import { Effect, Option } from "effect";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";
import { ClientLookup, clientLookup } from "./client-lookup.ts";
import { WebClientFiles } from "./web-client-files.ts";

/** Vite names every file under `assets/` after its content, so a name never changes meaning. */
const immutable = "public, max-age=31536000, immutable";

/** The browser checks back before each use, so a new build shows on the next load. */
const revalidate = "no-cache";

const notBuilt = HttpServerResponse.text(
  "The web client is not built. Run `bun run build:web` in the Caw repository, then reload.",
  { status: 404 },
);

const notFound = HttpServerResponse.text("Not found", { status: 404 });

/** Serves the built web client for every GET outside `/api`, with `index.html` for client routes. */
export const webClientRoutes = HttpRouter.addAll(
  Effect.gen(function* () {
    const files = yield* WebClientFiles;

    const served = (path: string, cacheControl: string) =>
      Effect.map(
        files.file(path),
        Option.map((file) =>
          HttpServerResponse.raw(file, {
            contentType: file.type,
            headers: { "cache-control": cacheControl },
          }),
        ),
      );

    const index = Effect.map(
      served("index.html", revalidate),
      Option.getOrElse(() => notBuilt),
    );

    const answer = (lookup: ClientLookup) =>
      ClientLookup.$match(lookup, {
        Asset: ({ path }) =>
          Effect.map(
            served(path, immutable),
            Option.getOrElse(() => notFound),
          ),
        FileOrRoute: ({ path }) =>
          Effect.flatMap(
            served(path, revalidate),
            Option.match({ onSome: Effect.succeed, onNone: () => index }),
          ),
        Route: () => index,
      });

    return [
      HttpRouter.route(
        "GET",
        "/*",
        Effect.flatMap(HttpServerRequest.HttpServerRequest, (request) =>
          answer(clientLookup(request.url)),
        ),
      ),
    ];
  }),
);
