import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { HttpClientRequest } from "effect/http";
import { daemonWith, setupWebApi } from "./testing/web-api-fixture.ts";

/** Holds a port on 127.0.0.1, as another daemon would, until the scope closes. */
const takenPort = Effect.map(
  Effect.acquireRelease(
    Effect.sync(() =>
      Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response("other") }),
    ),
    (other) => Effect.promise(() => other.stop(true)),
  ),
  (other) => other.port,
);

/** A port that was free a moment ago. */
const freePort = Effect.scoped(takenPort);

const portOf = (url: string) => Number(new URL(url).port);

describe("the web Channel's port", () => {
  it.effect("is CAW_WEB_PORT when the port setting is unset", () =>
    Effect.gen(function* () {
      const port = yield* freePort;

      const { url, app } = yield* setupWebApi.pipe(
        Effect.provide(daemonWith({ CAW_WEB_PORT: String(port) })),
      );

      expect([portOf(url), app]).toEqual([port, `http://caw.localhost:${port}`]);
    }).pipe(Effect.scoped),
  );

  it.effect("falls back to a free port when the default one is taken", () =>
    Effect.gen(function* () {
      const taken = yield* takenPort;

      yield* Effect.gen(function* () {
        const { url, call } = yield* setupWebApi;

        expect(portOf(url)).not.toBe(taken);
        expect((yield* call(HttpClientRequest.get("/agents"))).status).toBe(200);
      }).pipe(Effect.provide(daemonWith({ CAW_WEB_PORT: String(taken) })));
    }).pipe(Effect.scoped),
  );
});
