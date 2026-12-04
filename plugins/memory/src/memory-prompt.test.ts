import { describe, expect, it } from "@effect/vitest";
import { Array, Effect } from "effect";
import { TestClock } from "effect/testing";
import {
  agentA,
  agentB,
  call,
  inConversation,
  openSession,
  sqlite,
  startPlugin,
} from "./testing/memory-plugin-fixture.ts";

const indexOpening =
  "<memory-index>\nYour other Memories, most recently used first. memory_read opens one and memory_search finds a Memory by what it says; check here before saying you don't know.";

describe("Memories at SessionOpening", () => {
  it.effect("injects pinned global and Agent Memories in a stable order, dated", () =>
    Effect.gen(function* () {
      const registered = yield* startPlugin;
      yield* TestClock.setTime(Date.UTC(2026, 10, 20));
      const inA = call(registered, inConversation(agentA));
      const inB = call(registered, inConversation(agentB));

      yield* inA("memory_save", {
        scope: "agent",
        title: "A pinned",
        body: "a",
        pinned: true,
      });
      yield* inA("memory_save", { scope: "agent", title: "A loose", body: "b" });
      yield* inB("memory_save", {
        scope: "agent",
        title: "B pinned",
        body: "c",
        pinned: true,
      });
      yield* inB("memory_save", { scope: "global", title: "Shared", body: "d" });
      yield* TestClock.adjust("1 day");
      yield* inA("memory_update", { id: 1, body: "a2" });
      yield* inA("memory_pin", { id: 4, pinned: true });

      const promptA = yield* openSession(registered, agentA);
      const promptAgain = yield* openSession(registered, agentA);

      expect(promptA).toEqual([
        [
          "<pinned-memories>\nYour pinned Memories. memory_list shows all of them.",
          "#4 (global, pinned) Shared · updated 2026-11-20\nd",
          "#1 (agent, pinned) A pinned · updated 2026-11-21\na2",
          "</pinned-memories>",
        ].join("\n\n"),
        [indexOpening, "#2 (agent) A loose", "</memory-index>"].join("\n\n"),
      ]);
      expect(promptAgain).toEqual(promptA);
    }).pipe(Effect.provide(sqlite)),
  );

  it.effect("adds nothing when the Agent has no Memories", () =>
    Effect.gen(function* () {
      const registered = yield* startPlugin;

      yield* call(registered, inConversation(agentB))("memory_save", {
        scope: "agent",
        title: "B only",
        body: "x",
      });

      expect(yield* openSession(registered, agentA)).toEqual([]);
    }).pipe(Effect.provide(sqlite)),
  );

  it.effect("keeps the pinned section within its 2000-character budget", () =>
    Effect.gen(function* () {
      const registered = yield* startPlugin;
      const tool = call(registered, inConversation(agentA));

      yield* Effect.forEach(Array.range(1, 4), (n) =>
        tool("memory_save", {
          scope: "agent",
          title: `Big ${n}`,
          body: "x".repeat(500),
          pinned: true,
        }),
      );
      const unpinned = yield* tool("memory_pin", { id: 4, pinned: false });
      const repinned = yield* tool("memory_pin", { id: 4, pinned: true });
      const [section = ""] = yield* openSession(registered, agentA);

      expect(section.length).toBeLessThanOrEqual(2000);
      expect(section).toContain("#3 (agent, pinned) Big 3");
      expect(section).not.toContain("Big 4");
      expect(section).toContain("1 more pinned Memories did not fit");
      expect(unpinned).toBe("Unpinned #4 (agent) Big 4.");
      expect(repinned).toContain("1 pinned Memories no longer fit the 2000-character budget");
    }).pipe(Effect.provide(sqlite)),
  );

  it.effect("indexes the other Memories' titles, most recently used first", () =>
    Effect.gen(function* () {
      const registered = yield* startPlugin;
      const inA = call(registered, inConversation(agentA));

      yield* inA("memory_save", { scope: "agent", title: "Ada", body: "Ada's page" });
      yield* TestClock.adjust("1 minute");
      yield* inA("memory_save", { scope: "global", title: "Sam", body: "Sam's page" });
      yield* TestClock.adjust("1 minute");
      yield* inA("memory_save", { scope: "agent", title: "Pinned", body: "p", pinned: true });
      yield* call(registered, inConversation(agentB))("memory_save", {
        scope: "agent",
        title: "B's project",
        body: "b",
      });
      yield* TestClock.adjust("1 minute");
      yield* inA("memory_read", { id: 1 });

      const [, index] = yield* openSession(registered, agentA);

      expect(index).toBe(
        [indexOpening, "#1 (agent) Ada\n#2 (global) Sam", "</memory-index>"].join("\n\n"),
      );
    }).pipe(Effect.provide(sqlite)),
  );

  it.effect("keeps the index within its 1500-character budget and counts the rest", () =>
    Effect.gen(function* () {
      const registered = yield* startPlugin;
      const tool = call(registered, inConversation(agentA));

      yield* Effect.forEach(Array.range(1, 30), (n) =>
        tool("memory_save", { scope: "agent", title: `${n} `.padEnd(90, "x"), body: "x" }),
      );

      const [index = ""] = yield* openSession(registered, agentA);
      const listed = index.split("\n").filter((line) => line.startsWith("#")).length;
      const omitted = 30 - listed;

      expect(index.length).toBeLessThanOrEqual(1500);
      expect(omitted).toBeGreaterThan(0);
      expect(index).toContain(
        `${omitted} more Memories are not listed; memory_list shows them all and memory_read opens one.`,
      );
    }).pipe(Effect.provide(sqlite)),
  );
});
