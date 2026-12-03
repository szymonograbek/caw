import { DevToolsVite } from "@effect/ui-devtools/node";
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
      // SAFETY: tsconfig.base.json allows this experimental API, but the type-aware lint reads
      // vite.config.ts without tsconfig.node.json, so it does not see that allowance.
      // oxlint-disable-next-line effecttsgo/experimental-api-usage
      DevToolsVite.plugin(),
    ],
    optimizeDeps: { entries: ["src/main.ts"] },
    server: { proxy },
    preview: { proxy },
  };
});
