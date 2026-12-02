import { describe, expect, it } from "@effect/vitest";
import { Array, Effect } from "effect";
import {
  agentA,
  agentB,
  call,
  inConversation,
  sqlite,
  startPlugin,
} from "./testing/memory-plugin-fixture.ts";

describe("memory tools", () => {
  it.effect("saves, lists titles only, and reads a body", () =>
    Effect.gen(function* () {
      const tool = call(yield* startPlugin, inConversation(agentA));

      const saved = yield* tool("memory_save", {
        scope: "agent",
        title: "Deploy target",
        body: "Production runs on the hetzner box.",
      });

      const listed = yield* tool("memory_list", {});
      const read = yield* tool("memory_read", { id: 1 });

      expect(saved).toBe("Saved #1 (agent) Deploy target.");
      expect(listed).toBe("#1 (agent) Deploy target");
      expect(read).toBe("#1 (agent) Deploy target\n\nProduction runs on the hetzner box.");
    }).pipe(Effect.provide(sqlite)),
  );

  it.effect("shares agent Memories across the Agent's Conversations and no further", () =>
    Effect.gen(function* () {
      const registered = yield* startPlugin;
      const fromDiscord = call(registered, inConversation(agentA, "discord-room"));
      const fromWeb = call(registered, inConversation(agentA, "web-chat"));
      const fromOtherAgent = call(registered, inConversation(agentB));

      yield* fromDiscord("memory_save", { scope: "agent", title: "A only", body: "a" });
      yield* fromDiscord("memory_save", { scope: "global", title: "Everyone", body: "g" });

      const listedOnWeb = yield* fromWeb("memory_list", {});
      const readOnWeb = yield* fromWeb("memory_read", { id: 1 });
      const listedByB = yield* fromOtherAgent("memory_list", {});
      const readByB = yield* Effect.flip(fromOtherAgent("memory_read", { id: 1 }));

      expect(listedOnWeb).toBe("#2 (global) Everyone\n#1 (agent) A only");
      expect(readOnWeb).toBe("#1 (agent) A only\n\na");
      expect(listedByB).toBe("#2 (global) Everyone");
      expect(readByB.message).toContain("No Memory #1 is visible here");
    }).pipe(Effect.provide(sqlite)),
  );

  it.effect("updates and forgets Memories", () =>
    Effect.gen(function* () {
      const tool = call(yield* startPlugin, inConversation(agentA));

      yield* tool("memory_save", { scope: "agent", title: "Editor", body: "vim" });
      yield* tool("memory_update", { id: 1, body: "helix" });
      const read = yield* tool("memory_read", { id: 1 });
      const forgotten = yield* tool("memory_forget", { id: 1 });
      const listed = yield* tool("memory_list", {});

      expect(read).toBe("#1 (agent) Editor\n\nhelix");
      expect(forgotten).toBe("Forgot Memory #1.");
      expect(listed).toBe("No Memories yet.");
    }).pipe(Effect.provide(sqlite)),
  );

  it.effect("caps each Agent at 100 Memories until one is forgotten", () =>
    Effect.gen(function* () {
      const registered = yield* startPlugin;
      const tool = call(registered, inConversation(agentA));

      yield* Effect.forEach(Array.range(1, 100), (n) =>
        tool("memory_save", { scope: "agent", title: `Fact ${n}`, body: "x" }),
      );

      const rejected = yield* Effect.flip(
        tool("memory_save", { scope: "agent", title: "One more", body: "x" }),
      );

      const otherScope = yield* tool("memory_save", { scope: "global", title: "Fine", body: "x" });

      const otherAgent = yield* call(registered, inConversation(agentB))("memory_save", {
        scope: "agent",
        title: "B's first",
        body: "x",
      });

      yield* tool("memory_forget", { id: 1 });

      const afterForget = yield* tool("memory_save", {
        scope: "agent",
        title: "One more",
        body: "x",
      });

      expect(rejected.message).toBe(
        "This Agent already holds 100 Memories, the cap. Merge related Memories with memory_update or remove stale ones with memory_forget, then save again.",
      );
      expect(otherScope).toBe("Saved #101 (global) Fine.");
      expect(otherAgent).toBe("Saved #102 (agent) B's first.");
      expect(afterForget).toBe("Saved #103 (agent) One more.");
    }).pipe(Effect.provide(sqlite)),
  );

  it.effect("saves an 8000-character body and rejects a longer one on save and update", () =>
    Effect.gen(function* () {
      const tool = call(yield* startPlugin, inConversation(agentA));
      const long = "x".repeat(8001);

      const onSave = yield* Effect.flip(
        tool("memory_save", { scope: "global", title: "Long", body: long }),
      );

      const saved = yield* tool("memory_save", {
        scope: "global",
        title: "Page",
        body: "x".repeat(8000),
      });

      const onUpdate = yield* Effect.flip(tool("memory_update", { id: 1, body: long }));

      expect(saved).toBe("Saved #1 (global) Page.");
      expect(onSave.message).toContain("The body is 8001 characters; the cap is 8000.");
      expect(onUpdate.message).toContain("The body is 8001 characters; the cap is 8000.");
    }).pipe(Effect.provide(sqlite)),
  );
});
