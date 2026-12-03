import { lingui } from "@lingui/vite-plugin";
import stylex from "@stylexjs/unplugin/vite";
import type { PluginOption } from "vite";
import { defineConfig } from "vitest/config";

// oxlint-disable-next-line typescript/no-unsafe-assignment -- SAFETY: @stylexjs/unplugin types its Vite plugin factory as `any`; it returns a Vite plugin.
const stylexPlugin: PluginOption = stylex({ useCSSLayers: true });

export default defineConfig({
  plugins: [stylexPlugin, lingui({ macroTransform: true, cwd: import.meta.dirname })],
  test: {
    name: "web",
    include: ["src/**/*.test.ts", "dev/**/*.test.ts"],
  },
});
