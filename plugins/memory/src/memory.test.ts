import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SqliteClient } from "@effect/sql-sqlite-bun";
import { describe, expect, it } from "@effect/vitest";
import { Array, Effect, Layer, Option, PubSub, Stream } from "effect";
import { TestClock } from "effect/testing";
import { Conversation, Session } from "@gloaming/caw-plugin-sdk/conversation";
import { Agent } from "@gloaming/caw-plugin-sdk/agent";
import {
  AgentId,
  ChannelName,
  ConversationId,
  ExternalConversationId,
  HarnessName,
  ProfileName,
  SessionId,
} from "@gloaming/caw-plugin-sdk/ids";
import { Interceptor } from "@gloaming/caw-plugin-sdk/interceptors";
import type { CliCommand, PluginMessage } from "@gloaming/caw-plugin-sdk/plugin";
import { Caw, PluginContext } from "@gloaming/caw-plugin-sdk/plugin";
import { Profile } from "@gloaming/caw-plugin-sdk/profile";
import type { Tool, ToolContext } from "@gloaming/caw-plugin-sdk/tool";
import memory from "./index.ts";

interface Registered {
  readonly tools: Array<Tool>;
  readonly interceptors: Array<Interceptor>;
  readonly commands: Array<CliCommand>;
}

/** Starts the plugin as core would: migrations first, then its layer with a fake Caw. */
const startPlugin = Effect.gen(function* () {
  const registered: Registered = { tools: [], interceptors: [], commands: [] };
  const unused = Effect.die("not used by the memory plugin");

  const caw = Layer.succeed(Caw)({
    registerChannel: () => unused,
    registerHarness: () => unused,
    registerTool: (tool) => Effect.sync(() => registered.tools.push(tool)),
    registerInterceptor: (interceptor) =>
      Effect.sync(() => registered.interceptors.push(interceptor)),
    registerCliCommand: (command) => Effect.sync(() => registered.commands.push(command)),
    registerProfiles: () => unused,
    events: Stream.empty,
    bus: yield* PubSub.unbounded<PluginMessage>(),
    conversation: () => unused,
    send: () => unused,
    deliverTask: () => unused,
  });

  const pluginContext = Layer.succeed(PluginContext)({
    name: memory.name,
    get: () => unused,
    set: () => unused,
  });

  yield* Effect.forEach(memory.migrations, (migration) => migration.run);
  yield* Layer.build(memory.layer({}).pipe(Layer.provide(Layer.merge(caw, pluginContext))));

  return registered;
});

const sqlite = SqliteClient.layer({ filename: ":memory:" });

const agentA = AgentId.make("agent-a");

const agentB = AgentId.make("agent-b");

/** A Conversation bound to `agent`; its id is irrelevant to Memory. */
const inConversation = (agent: AgentId, id = `room-of-${agent}`): ToolContext => ({
  conversationId: ConversationId.make(id),
  agentId: agent,
  sessionId: SessionId.make(`session-${id}`),
});

const call =
  (registered: Registered, context: ToolContext) =>
  (name: string, input: Record<string, string | number | boolean>) =>
    Array.findFirst(registered.tools, (tool) => tool.name === name).pipe(
      Effect.fromOption,
      Effect.orDie,
      Effect.flatMap((tool) => tool.run(input, context)),
    );

const conversationOf = (agent: AgentId) =>
  new Conversation({
    id: ConversationId.make(`room-of-${agent}`),
    channel: ChannelName.make("discord"),
    externalId: ExternalConversationId.make(`external-${agent}`),
    parentId: Option.none(),
    agentId: agent,
    replyMode: "threaded",
  });

/** What the plugin adds to the system prompt of a Session opening for `agent`. */
const openSession = (registered: Registered, agent: AgentId) =>
  Effect.forEach(registered.interceptors.filter(Interceptor.$is("SessionOpening")), (interceptor) =>
    interceptor.handle({
      conversation: conversationOf(agent),
      agent: new Agent({ id: agent, name: "discord room", profile: Option.none() }),
      session: new Session({
        id: SessionId.make("session-1"),
        conversationId: conversationOf(agent).id,
        harness: HarnessName.make("claude"),
        profile: ProfileName.make("default"),
        status: "live",
        forkedFrom: Option.none(),
      }),
      profile: new Profile({
        name: ProfileName.make("default"),
        harness: HarnessName.make("claude"),
        env: {},
        model: Option.none(),
        cwd: Option.none(),
        settingSources: Option.none(),
        effort: Option.none(),
      }),
    }),
  ).pipe(Effect.map((contributions) => contributions.flatMap((c) => c.systemPrompt)));

const exportMemories = (registered: Registered, args: ReadonlyArray<string>) =>
  Array.findFirst(registered.commands, (command) => command.name === "memory").pipe(
    Effect.fromOption,
    Effect.orDie,
    Effect.flatMap((command) =>
      command.run(["export", ...args], { conversationId: Option.none(), cwd: "/" }),
    ),
  );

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

  it.effect("rejects bodies over 1000 characters on save and update", () =>
    Effect.gen(function* () {
      const tool = call(yield* startPlugin, inConversation(agentA));
      const long = "x".repeat(1001);

      const onSave = yield* Effect.flip(
        tool("memory_save", { scope: "global", title: "Long", body: long }),
      );

      yield* tool("memory_save", { scope: "global", title: "Short", body: "x".repeat(1000) });
      const onUpdate = yield* Effect.flip(tool("memory_update", { id: 1, body: long }));

      expect(onSave.message).toContain("The body is 1001 characters; the cap is 1000.");
      expect(onUpdate.message).toContain("The body is 1001 characters; the cap is 1000.");
    }).pipe(Effect.provide(sqlite)),
  );
});

describe("pinned Memories at SessionOpening", () => {
  it.effect("injects pinned global and Agent Memories in a stable order", () =>
    Effect.gen(function* () {
      const registered = yield* startPlugin;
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
      yield* inA("memory_pin", { id: 4, pinned: true });

      const promptA = yield* openSession(registered, agentA);
      const promptAgain = yield* openSession(registered, agentA);

      expect(promptA).toEqual([
        [
          "<pinned-memories>\nYour pinned Memories. memory_list shows all of them.",
          "#4 (global) Shared\nd",
          "#1 (agent) A pinned\na",
          "</pinned-memories>",
        ].join("\n\n"),
      ]);
      expect(promptAgain).toEqual(promptA);
    }).pipe(Effect.provide(sqlite)),
  );

  it.effect("adds nothing when no Memory is pinned", () =>
    Effect.gen(function* () {
      const registered = yield* startPlugin;

      yield* call(registered, inConversation(agentA))("memory_save", {
        scope: "agent",
        title: "Loose",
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
      expect(section).toContain("#3 (agent) Big 3");
      expect(section).not.toContain("Big 4");
      expect(section).toContain("1 more pinned Memories did not fit");
      expect(unpinned).toBe("Unpinned #4 (agent) Big 4.");
      expect(repinned).toContain("1 pinned Memories no longer fit the 2000-character budget");
    }).pipe(Effect.provide(sqlite)),
  );
});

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
      yield* TestClock.adjust("2 days");
      yield* call(registered, inConversation(agentA))("memory_read", { id: 1 });

      const markdown = yield* exportMemories(registered, []);

      expect(markdown).toBe(
        [
          "# Caw Memories",
          "## Global",
          "### Name",
          "Call me Sam.",
          "_#2 · saved 2026-11-20 · last used 2026-11-20_",
          "## Agent agent-a",
          "### Editor (pinned)",
          "helix",
          "_#1 · saved 2026-11-20 · last used 2026-11-22_",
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
