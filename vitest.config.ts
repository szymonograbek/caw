import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: "caw",
          include: ["{packages,plugins}/*/src/**/*.test.ts"],
          // The web client's tests run in its own project, in a browser environment under Node.
          exclude: ["packages/web/**", "**/node_modules/**"],
          // Runs under Bun (`bun --bun vitest`) so `bun:sqlite` exists; the default forks pool crashes on Bun.
          pool: "threads",
        },
      },
      "tools/oxlint",
      "packages/web",
    ],
  },
});
