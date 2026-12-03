import { BunHttpServer } from "@effect/platform-bun";
import { Cause, Config, Duration, Effect, Layer, Option, Predicate } from "effect";
import { HttpServer } from "effect/http";
import { Port } from "./settings.ts";

/**
 * The port when the `port` setting is not set: `CAW_WEB_PORT`, else 2290
 * ("caw" on a phone keypad). A fixed port keeps the app's address the same
 * across restarts, for bookmarks and the address bar's suggestions.
 */
const defaultPort = Config.schema(Port, "CAW_WEB_PORT").pipe(Config.withDefault(2290));

/** The server listens on loopback only: whoever reaches it can talk to every Agent. */
const serveOn = (port: number) =>
  BunHttpServer.make({
    hostname: "127.0.0.1",
    port,
    // Live streams never finish on their own, so the default 20 s wait would hold up every stop
    // while a browser tab is open. Other requests are short and finish well within this.
    gracefulShutdownTimeout: Duration.seconds(1),
  });

/** `Bun.serve` throws when another process holds the port, which reaches here as a defect. */
const isAddressInUse = (cause: Cause.Cause<unknown>) =>
  cause.reasons.some(
    (reason) =>
      Cause.isDieReason(reason) &&
      Predicate.hasProperty(reason.defect, "code") &&
      reason.defect.code === "EADDRINUSE",
  );

/** Another daemon, such as one from a second checkout, holds the default port: take a free one. */
const onFreePort = (taken: number) =>
  Effect.tap(serveOn(0), (server) =>
    Effect.logWarning("The web Channel's default port is taken; listening on a free port").pipe(
      Effect.annotateLogs({ takenPort: taken, url: HttpServer.formatAddress(server.address) }),
    ),
  );

const server = (port: Option.Option<number>) =>
  Option.match(port, {
    onSome: serveOn,
    onNone: () =>
      Effect.flatMap(defaultPort, (fixed) =>
        Effect.catchCauseIf(serveOn(fixed), isAddressInUse, () => onFreePort(fixed)),
      ),
  });

/**
 * The web Channel's server. The `port` setting, when set, is used exactly, and
 * the Plugin fails when it is taken. Otherwise the server takes the default
 * port, or a free one when that is taken, so a second daemon still starts.
 */
export const listening = (port: Option.Option<number>) =>
  Layer.mergeAll(
    // Without a listening server the Plugin can do nothing.
    Layer.effect(HttpServer.HttpServer, Effect.orDie(server(port))),
    BunHttpServer.layerHttpServices,
  );
