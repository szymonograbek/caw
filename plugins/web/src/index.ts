import { BunHttpServer } from "@effect/platform-bun";
import { PluginName } from "@gloaming/caw-plugin-sdk/ids";
import type { CliCommand } from "@gloaming/caw-plugin-sdk/plugin";
import { definePlugin, Caw } from "@gloaming/caw-plugin-sdk/plugin";
import { Effect, Layer, Option, Redacted } from "effect";
import { SecureRandom } from "effect/crypto";
import { HttpRouter, HttpServer } from "effect/http";
import { webGuide } from "./guide.ts";
import { WebSettings } from "./settings.ts";
import { webApi } from "./web-api.ts";
import { WebChat } from "./web-chat.ts";
import { WebMessageStore } from "./web-message-store.ts";
import { webMigrations } from "./web-messages-table.ts";
import { webToken } from "./web-token.ts";

const webCommand = (url: string, token: Redacted.Redacted): CliCommand => ({
  name: "web",
  summary: "Print the web Channel's URL and bearer token",
  run: () => Effect.succeed(`url    ${url}\ntoken  ${Redacted.value(token)}`),
});

/** Registers the Channel once the server listens, and tells people where it is. */
const announce = (token: Redacted.Redacted) =>
  Layer.effectDiscard(
    Effect.gen(function* () {
      const caw = yield* Caw;
      const chat = yield* WebChat;
      const server = yield* HttpServer.HttpServer;
      const url = HttpServer.formatAddress(server.address);

      yield* caw.registerChannel(chat.channel);
      yield* caw.registerCliCommand(webCommand(url, token));
      yield* Effect.logInfo("Web Channel listening").pipe(Effect.annotateLogs({ url }));
    }),
  );

/** The server listens on loopback only: whoever reaches it can talk to every Agent. */
const listening = (port: number) =>
  // Without a listening server the Plugin can do nothing.
  Layer.orDie(BunHttpServer.layer({ hostname: "127.0.0.1", port }));

export default definePlugin({
  name: PluginName.make("web"),
  settings: WebSettings,
  migrations: webMigrations,
  guide: [webGuide],
  skillDir: Option.none(),
  layer: (settings) =>
    Layer.unwrap(
      Effect.map(webToken, (token) =>
        Layer.mergeAll(
          HttpRouter.serve(webApi(token), { disableListenLog: true }),
          announce(token),
        ),
      ),
    ).pipe(
      Layer.provide([
        WebChat.layer(settings.person).pipe(Layer.provide(WebMessageStore.layer)),
        listening(settings.port),
        SecureRandom.layerWebCrypto,
      ]),
    ),
});
