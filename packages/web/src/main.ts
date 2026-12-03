import { Effect, Layer } from "effect";
import { FetchHttpClient } from "effect/http";
import { Router } from "effect/ui";
import { BrowserHost, BrowserRouter } from "effect/ui/html";
import { App } from "./App.ts";
import { isPrefixedLocale, localeOfPath } from "./i18n/localePrefix.ts";
import { AppRoute } from "./routes.ts";

const container = Effect.suspend(() => {
  const element = document.getElementById("root");

  return element === null
    ? Effect.die(new Error("index.html has no #root element"))
    : Effect.succeed(element);
});

const props = Router.props(AppRoute).pipe(
  Effect.map(({ route }) => ({ route, locale: localeOfPath(window.location.pathname) })),
);

const Main = Layer.unwrap(
  Effect.map(container, (root) => BrowserHost.mount(App, props, root)),
).pipe(
  Layer.provide([
    BrowserRouter.layer({
      routes: AppRoute,
      base: isPrefixedLocale,
      // A new Page's draft holds a navigation block until it is created, to create it before
      // the person leaves. Closing the tab loses a draft not created yet, without the
      // browser's "Leave site?" prompt the block would otherwise ask for: creating it takes
      // two requests, the second needing the first's answer, which a closing tab never reads.
      // An edit to a saved Page is sent as the tab closes (see `SaveOnLeave`).
      warnOnUnload: false,
    }),
    FetchHttpClient.layer,
  ]),
);

Layer.launch(Main).pipe(Effect.runFork);
