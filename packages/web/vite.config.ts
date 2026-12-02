import { foldkit } from "@foldkit/vite-plugin";
import { lingui } from "@lingui/vite-plugin";
import stylex from "@stylexjs/unplugin/vite";
import type { PluginOption } from "vite";
import { defineConfig } from "vite";
import { Option } from "effect";
import { apiGuard, apiProxy } from "./dev/api-proxy.ts";
import { webChannelFromEnv } from "./dev/web-channel-env.ts";

// oxlint-disable-next-line typescript/no-unsafe-assignment -- SAFETY: @stylexjs/unplugin types its Vite plugin factory as `any`; it returns a Vite plugin.
const stylexPlugin: PluginOption = stylex({ useCSSLayers: true });

export default defineConfig(() => {
  const maybeChannel = webChannelFromEnv();
  const proxy = Option.match(maybeChannel, { onNone: () => ({}), onSome: apiProxy });

  return {
    plugins: [
      stylexPlugin,
      lingui({ macroTransform: true, cwd: import.meta.dirname }),
      apiGuard(maybeChannel),
      foldkit(),
    ],
    optimizeDeps: { entries: ["src/entry.ts"] },
    server: { proxy },
    preview: { proxy },
  };
});
