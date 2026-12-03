import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { HttpClientRequest } from "effect/http";
import { daemon, setupWeb } from "../testing/web-api-fixture.ts";

const index = '<!doctype html><script type="module" src="/assets/index-abc.js"></script>';

const build = {
  "index.html": new Blob([index], { type: "text/html;charset=utf-8" }),
  "assets/index-abc.js": new Blob(["console.log(1)"], { type: "text/javascript;charset=utf-8" }),
  "icon.svg": new Blob(["<svg/>"], { type: "image/svg+xml" }),
};

/** Starts the web Plugin over `files` as the build; `get` GETs a path from the server's root, as a browser on `caw.localhost` would. */
const serving = (files: Readonly<Record<string, Blob>>) =>
  Effect.map(setupWeb(files), ({ http, app, url, call }) => {
    const get = (path: string, host = "caw.localhost:2290") =>
      Effect.flatMap(
        http.execute(
          HttpClientRequest.get(`${url}${path}`).pipe(HttpClientRequest.setHeader("host", host)),
        ),
        (response) =>
          Effect.map(response.text, (body) => ({
            status: response.status,
            type: response.headers["content-type"],
            cache: response.headers["cache-control"],
            body,
          })),
      );

    return { get, call, app, url };
  });

describe("web client", () => {
  it.effect("answers the root and every client route with index.html, checked on each load", () =>
    Effect.gen(function* () {
      const { get } = yield* serving(build);

      for (const path of ["/", "/pages/trip", "/agents/a1?tab=chat", "/no/such/page"]) {
        expect(yield* get(path)).toEqual({
          status: 200,
          type: "text/html;charset=utf-8",
          cache: "no-cache",
          body: index,
        });
      }
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );

  it.effect("serves built files with their type, and hashed assets cached for good", () =>
    Effect.gen(function* () {
      const { get } = yield* serving(build);

      expect(yield* get("/assets/index-abc.js")).toEqual({
        status: 200,
        type: "text/javascript;charset=utf-8",
        cache: "public, max-age=31536000, immutable",
        body: "console.log(1)",
      });
      expect(yield* get("/icon.svg")).toMatchObject({
        status: 200,
        type: "image/svg+xml",
        cache: "no-cache",
      });
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );

  it.effect("answers a missing asset with 404, not the page", () =>
    Effect.gen(function* () {
      const { get } = yield* serving(build);

      expect(yield* get("/assets/index-old.js")).toMatchObject({ status: 404, body: "Not found" });
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );

  it.effect("keeps unknown API paths in JSON", () =>
    Effect.gen(function* () {
      const { call } = yield* serving(build);

      const response = yield* call(HttpClientRequest.get("/no-such-route"));

      expect(response.status).toBe(404);
      expect(yield* response.json).toEqual({ error: "Not found" });
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );

  it.effect("says how to build the client when there is no build, and keeps the API", () =>
    Effect.gen(function* () {
      const { get, call } = yield* serving({});

      const page = yield* get("/pages/trip");

      expect(page.status).toBe(404);
      expect(page.body).toContain("bun run build:web");
      expect((yield* call(HttpClientRequest.get("/agents"))).status).toBe(200);
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );

  it.effect("`caw web` names the app at caw.localhost, on the server's port", () =>
    Effect.gen(function* () {
      const { app, url } = yield* serving(build);

      expect(app).toBe(url.replace("http://127.0.0.1:", "http://caw.localhost:"));
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );

  it.effect("refuses another host's name for the page too", () =>
    Effect.gen(function* () {
      const { get } = yield* serving(build);

      expect(yield* get("/", "evil.example")).toMatchObject({ status: 403 });
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );
});
