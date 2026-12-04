import { PluginSetup } from "@gloaming/caw-plugin-sdk/setup";
import { Effect } from "effect";

/** The web Channel asks nothing: Caw serves it on loopback with a token it makes itself. */
export const webSetup: PluginSetup = PluginSetup.Channel({
  title: "Web",
  hint: "browser app on this computer",
  questions: [],
  configure: () =>
    Effect.succeed({
      report: ["Caw serves the web app on this computer only."],
      env: {},
      open: ["caw web", "the web app's address, to say hello"],
    }),
});
