import { BunFileSystem, BunHttpServer, BunPath } from "@effect/platform-bun";
import { PluginName } from "@gloaming/caw-plugin-sdk/ids";
import type { CliCommand } from "@gloaming/caw-plugin-sdk/plugin";
import { definePlugin, Caw } from "@gloaming/caw-plugin-sdk/plugin";
import { Duration, Effect, Layer, Option, Predicate, Redacted } from "effect";
import { SecureRandom } from "effect/crypto";
import { HttpRouter, HttpServer } from "effect/http";
import { webClientRoutes } from "./client/web-client-routes.ts";
import { WebClientFiles } from "./client/web-client-files.ts";
import { dashboardCommand } from "./dashboard/dashboard-command.ts";
import { DashboardFile } from "./dashboard/dashboard-file.ts";
import { dashboardGuide, pagesGuide, webGuide } from "./guide.ts";
import { MainAgent } from "./main-agent.ts";
import { WebSettings } from "./settings.ts";
import { webApi } from "./web-api.ts";
import { WebChat } from "./web-chat.ts";
import { WebMessageStore } from "./web-message-store.ts";
import { webMigrations } from "./web-migrations.ts";
import { webToken } from "./web-token.ts";
import { pageCommand } from "./workspace/page-command.ts";
import { CommentReplies } from "./workspace/comment-replies.ts";
import { PageAgents } from "./workspace/page-agents.ts";
import { PageComments } from "./workspace/page-comments.ts";
import { PagePresence } from "./workspace/page-presence.ts";
import { PageReview } from "./workspace/page-review.ts";
import { PageStore } from "./workspace/page-store.ts";

/** Where the person opens the web app: a loopback name the server accepts, and that no one has to remember a number for. */
const appUrl = (port: number) => `http://caw.localhost:${port}`;

const webCommand = (url: string, app: string, token: Redacted.Redacted): CliCommand => ({
  name: "web",
  summary: "Print the web app's address, and the web Channel's URL and bearer token",
  run: () => Effect.succeed(`app    ${app}\nurl    ${url}\ntoken  ${Redacted.value(token)}`),
});

/** Registers the Channel once the server listens, and tells people where it is. */
const announce = (token: Redacted.Redacted) =>
  Layer.effectDiscard(
    Effect.gen(function* () {
      const caw = yield* Caw;
      const chat = yield* WebChat;
      const server = yield* HttpServer.HttpServer;
      const url = HttpServer.formatAddress(server.address);

      // The server listens on 127.0.0.1, never on a Unix socket.
      const app = Predicate.isTagged(server.address, "UnixPathAddress")
        ? url
        : appUrl(server.address.port);

      yield* caw.registerChannel(chat.channel);
      yield* caw.registerCliCommand(webCommand(url, app, token));
      yield* Effect.logInfo("Web Channel listening").pipe(Effect.annotateLogs({ url, app }));
    }),
  );

/** `caw page` and `caw dashboard`. */
const workspaceCommands = Layer.effectDiscard(
  Effect.gen(function* () {
    const caw = yield* Caw;
    const page = yield* pageCommand;
    const dashboard = yield* dashboardCommand;

    yield* caw.registerCliCommand(page);
    yield* caw.registerCliCommand(dashboard);
  }),
);

/** The web chats, the Main Agent, Pages with their review, and the Dashboard. */
const services = (settings: WebSettings) => {
  const chat = WebChat.layer(settings.person).pipe(Layer.provide(WebMessageStore.layer));
  const mainAgent = MainAgent.layer.pipe(Layer.provide(chat));

  const presence = PagePresence.layer.pipe(Layer.provide(PageStore.layer));

  const review = PageReview.layer(Duration.seconds(settings.reviewDelaySeconds)).pipe(
    Layer.provide([PageStore.layer, PageAgents.layer, presence, mainAgent, chat]),
  );

  const comments = PageComments.layer.pipe(Layer.provide(PageStore.layer));

  const replies = CommentReplies.layer.pipe(
    Layer.provide([comments, PageStore.layer, PageAgents.layer, presence, mainAgent, chat]),
  );

  return Layer.mergeAll(
    chat,
    mainAgent,
    PageStore.layer,
    PageAgents.layer,
    presence,
    review,
    comments,
    replies,
    DashboardFile.layer,
  ).pipe(Layer.provide([BunFileSystem.layer, BunPath.layer, SecureRandom.layerWebCrypto]));
};

/** The server listens on loopback only: whoever reaches it can talk to every Agent. */
const listening = (port: number) =>
  // Without a listening server the Plugin can do nothing.
  Layer.orDie(
    BunHttpServer.layer({
      hostname: "127.0.0.1",
      port,
      // Live streams never finish on their own, so the default 20 s wait would hold up every stop
      // while a browser tab is open. Other requests are short and finish well within this.
      gracefulShutdownTimeout: Duration.seconds(1),
    }),
  );

/** The web Plugin, serving the web client from `clientFiles`. */
export const webPlugin = (clientFiles: Layer.Layer<WebClientFiles>) =>
  definePlugin({
    name: PluginName.make("web"),
    settings: WebSettings,
    migrations: webMigrations,
    guide: [webGuide, pagesGuide, dashboardGuide],
    skillDir: Option.none(),
    layer: (settings) =>
      Layer.unwrap(
        Effect.map(webToken, (token) =>
          Layer.mergeAll(
            HttpRouter.serve(Layer.mergeAll(webApi(token), webClientRoutes), {
              disableListenLog: true,
            }),
            announce(token),
            workspaceCommands,
            MainAgent.role,
          ),
        ),
      ).pipe(
        Layer.provide([
          services(settings),
          clientFiles,
          listening(settings.port),
          SecureRandom.layerWebCrypto,
        ]),
      ),
  });

export default webPlugin(WebClientFiles.layer);
