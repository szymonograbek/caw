import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { TestClock } from "effect/testing";
import {
  agentA,
  agentB,
  call,
  exportMemories,
  inConversation,
  sqlite,
  startPlugin,
} from "./testing/memory-plugin-fixture.ts";

describe("caw memory export", () => {
  it.effect("prints every Memory as markdown with its dates", () =>
    Effect.gen(function* () {
      const registered = yield* startPlugin;

      yield* TestClock.setTime(Date.UTC(2026, 10, 20));
      yield* call(registered, inConversation(agentA))("memory_save", {
        scope: "agent",
        title: "Editor",
        body: "helix",
        pinned: true,
      });
      yield* call(registered, inConversation(agentB))("memory_save", {
        scope: "global",
        title: "Name",
        body: "Call me Sam.",
      });
      yield* TestClock.adjust("1 day");
      yield* call(registered, inConversation(agentB))("memory_update", {
        id: 2,
        body: "Call me Sam.",
      });
      yield* TestClock.adjust("1 day");
      yield* call(registered, inConversation(agentA))("memory_read", { id: 1 });

      const markdown = yield* exportMemories(registered, []);

      expect(markdown).toBe(
        [
          "# Caw Memories",
          "## Global",
          "### Name",
          "Call me Sam.",
          "_#2 · saved 2026-11-20 · updated 2026-11-21 · last used 2026-11-21_",
          "## Agent agent-a",
          "### Editor (pinned)",
          "helix",
          "_#1 · saved 2026-11-20 · updated 2026-11-20 · last used 2026-11-22_",
        ].join("\n\n"),
      );
    }).pipe(Effect.provide(sqlite)),
  );

  it.effect("writes the markdown to an absolute --out path", () =>
    Effect.gen(function* () {
      const registered = yield* startPlugin;
      const directory = yield* Effect.promise(() => mkdtemp(join(tmpdir(), "caw-memory-")));
      const out = join(directory, "memories.md");

      const printed = yield* exportMemories(registered, ["--out", out]);
      const written = yield* Effect.promise(() => Bun.file(out).text());
      yield* Effect.promise(() => rm(directory, { recursive: true }));

      expect(printed).toBe(`Exported 0 Memories to ${out}.`);
      expect(written).toBe("# Caw Memories\n\nNo Memories.\n");
    }).pipe(Effect.provide(sqlite)),
  );

  it.effect("requires an absolute --out path", () =>
    Effect.gen(function* () {
      const registered = yield* startPlugin;

      const error = yield* Effect.flip(exportMemories(registered, ["--out", "memories.md"]));

      expect(error.message).toContain("--out must be an absolute path");
    }).pipe(Effect.provide(sqlite)),
  );
});
