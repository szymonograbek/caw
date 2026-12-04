import * as NodePath from "node:path";
import { describe, expect, it } from "@effect/vitest";
import { ConversationPlace } from "@gloaming/caw-plugin-sdk/channel";
import { EventName } from "@gloaming/caw-plugin-sdk/event-log";
import {
  AgentId,
  ChannelName,
  ConversationId,
  ExternalConversationId,
  PluginName,
} from "@gloaming/caw-plugin-sdk/ids";
import { definePlugin } from "@gloaming/caw-plugin-sdk/plugin";
import { Effect, Exit, Layer, Option, Ref, Schema } from "effect";
import { writeAgentFiles } from "../home/agent-files.ts";
import { CawHome } from "../home/caw-home.ts";
import { HostFiles } from "../home/host-files.ts";
import { fromDefinition } from "../plugins/loaded-plugin.ts";
import { DaemonLifecycle } from "../rpc/daemon-lifecycle.ts";
import { CawClient } from "../rpc/rpc-client.ts";
import { rpcServerLayer } from "../rpc/rpc-server.ts";
import { Conversations } from "../store/conversations.ts";
import { makeFakeChannel } from "../testing/fake-channel.ts";
import type { FakeHarness } from "../testing/fake-harness.ts";
import { makeFakeHarness } from "../testing/fake-harness.ts";
import {
  eventually,
  message,
  startHarnessWith,
  startPlugins,
  temporaryHome,
  testCoreLayer,
} from "../testing/test-daemon.ts";

const server = Layer.unwrap(
  Effect.map(temporaryHome, (home) =>
    rpcServerLayer.pipe(
      Layer.provideMerge(Layer.merge(testCoreLayer(home), DaemonLifecycle.layer)),
    ),
  ),
);

/** `caw <argv>` through the daemon socket, as the CLI sends it. */
const caw = (argv: ReadonlyArray<string>, conversationId = Option.none<string>()) =>
  Effect.gen(function* () {
    const home = yield* CawHome;

    return yield* CawClient.use((client) =>
      client.RunCommand({
        argv,
        conversationId: Option.map(conversationId, (id) => ConversationId.make(id)),
        agentId: Option.none(),
        cwd: "/",
      }),
    ).pipe(Effect.provide(CawClient.layer(home.socket)));
  });

const dm = ConversationPlace.Direct();

const conversationOf = (externalId: string) =>
  Conversations.use((all) =>
    all.find(ChannelName.make("fake"), ExternalConversationId.make(externalId)),
  ).pipe(Effect.flatMap(Effect.fromOption));

const sessionCount = (harness: FakeHarness, count: number) =>
  eventually(Effect.map(Ref.get(harness.sessions), (all) => all.length >= count));

const failure = (text: string) => Exit.fail(expect.objectContaining({ message: text }));

/** A Plugin that only declares the Events it publishes. */
const mailPlugin = fromDefinition(
  definePlugin({
    name: PluginName.make("mail"),
    settings: Schema.Struct({}),
    migrations: [],
    guide: [],
    events: [
      {
        name: EventName.make("received"),
        summary: "An email arrived",
        fields: [
          { path: "from", summary: "The sender" },
          { path: "subject", summary: "The subject line" },
        ],
      },
    ],
    skillDir: Option.none(),
    layer: () => Layer.empty,
  }),
);

describe("core CLI commands", () => {
  it.live("list, disable, order and configure Plugins", () =>
    Effect.gen(function* () {
      const channel = yield* makeFakeChannel;
      const harness = yield* makeFakeHarness;

      yield* startPlugins(channel, harness);
      yield* DaemonLifecycle.use((daemon) => daemon.markReady);

      expect(yield* caw(["plugin", "list"])).toBe("fake  running  (built in)");
      expect(yield* caw(["plugin", "disable", "fake"])).toContain("Disabled plugin fake.");
      expect(yield* caw(["plugin", "list"])).toBe("fake  disabled  (built in)");
      expect(yield* caw(["plugin", "enable", "fake"])).toContain("Enabled plugin fake.");
      expect(yield* caw(["plugin", "set", "fake", "mood=calm", "level=3"])).toContain(
        "Updated settings of fake.",
      );
      expect(yield* caw(["plugin", "order", "fake"])).toBe("Plugin order: fake");

      expect(yield* Effect.exit(caw(["plugin", "remove", "fake"]))).toEqual(
        failure("fake is built in; disable it instead: caw plugin disable fake"),
      );
      expect(yield* Effect.exit(caw(["plugin", "enable", "ghost"]))).toEqual(
        failure("No plugin named ghost. Run `caw plugin list`."),
      );
    }).pipe(Effect.provide(server), Effect.scoped),
  );

  it.effect("shows and changes the Conversation the invoking Session runs in", () =>
    Effect.gen(function* () {
      const channel = yield* makeFakeChannel;
      const harness = yield* makeFakeHarness;

      yield* startPlugins(channel, harness);
      yield* DaemonLifecycle.use((daemon) => daemon.markReady);
      yield* channel.say(message("room", "m1", "hello"));
      yield* eventually(Effect.map(Ref.get(channel.sent), (sent) => sent.length === 1));

      const room = yield* Conversations.use((all) =>
        all.find(ChannelName.make("fake"), ExternalConversationId.make("room")),
      ).pipe(Effect.flatMap(Effect.fromOption));

      const threadConversation = yield* Conversations.use((all) =>
        all.find(ChannelName.make("fake"), ExternalConversationId.make("thread-m1")),
      ).pipe(Effect.flatMap(Effect.fromOption));

      const inThread = Option.some(threadConversation.id);

      expect(yield* Effect.exit(caw(["conversation", "show"]))).toEqual(
        failure("Pass --conversation <id>; there is no CAW_CONVERSATION_ID here."),
      );

      const shown = yield* caw(["conversation", "show"], inThread);

      expect(shown).toContain(`Thread of ${room.id} (fake room)`);
      expect(shown).toContain("Reply mode: threaded");
      expect(shown).toContain(`Agent: ${room.agentId} (fake room)`);
      expect(shown).toContain("Profile: default (not set)");
      expect(shown).toMatch(/Session: \S+ \(live, profile default\)/);

      expect(yield* caw(["conversation", "set", "--reply-mode", "inline"], inThread)).toBe(
        `Reply mode of ${room.id} is now inline.`,
      );
      expect(yield* caw(["conversation", "show", "--conversation", room.id])).toContain(
        "Reply mode: inline",
      );
    }).pipe(Effect.provide(server), Effect.scoped),
  );

  it.effect("adds an Agent with a purpose and binds two Conversations to its Workspace", () =>
    Effect.gen(function* () {
      const channel = yield* makeFakeChannel;
      const harness = yield* makeFakeHarness;
      const home = yield* CawHome;

      yield* startPlugins(channel, harness);
      yield* DaemonLifecycle.use((daemon) => daemon.markReady);
      yield* channel.say(message("dm-a", "m1", "hi", dm));
      yield* channel.say(message("dm-b", "m2", "hi", dm));
      yield* sessionCount(harness, 2);

      const id = AgentId.make(
        yield* caw(["agent", "add", "Research", "--purpose", "Find papers."]),
      );

      const purpose = yield* HostFiles.use((files) =>
        files.readText(NodePath.join(home.workspace(id), "CLAUDE.md")),
      );

      expect(purpose).toEqual(Option.some("Find papers.\n"));
      expect(yield* caw(["agent", "list"])).toContain(`${id}  Research  default`);

      const dmA = yield* conversationOf("dm-a");
      const dmB = yield* conversationOf("dm-b");

      expect(yield* caw(["conversation", "set", "--agent", id], Option.some(dmA.id))).toBe(
        `Conversation ${dmA.id} and its threads are now bound to agent ${id} (Research); their next message starts a new Session.`,
      );
      yield* caw(["conversation", "set", "--conversation", dmB.id, "--agent", id]);

      // Binding closed the old Sessions, so both start anew in the shared Workspace.
      yield* channel.say(message("dm-a", "m3", "again", dm));
      yield* channel.say(message("dm-b", "m4", "again", dm));
      yield* sessionCount(harness, 4);

      const opened = (yield* Ref.get(harness.sessions)).map(({ request }) => request);

      expect(opened.slice(2).map((request) => [request.start._tag, request.cwd])).toEqual([
        ["New", home.workspace(id)],
        ["New", home.workspace(id)],
      ]);
      expect(yield* caw(["conversation", "show"], Option.some(dmB.id))).toContain(
        `Agent: ${id} (Research)`,
      );
    }).pipe(Effect.provide(server), Effect.scoped),
  );

  it.effect("adds, lists and changes an Agent's description", () =>
    Effect.gen(function* () {
      const home = yield* CawHome;

      const channel = yield* makeFakeChannel;
      const harness = yield* makeFakeHarness;

      yield* startPlugins(channel, harness);
      yield* DaemonLifecycle.use((daemon) => daemon.markReady);

      const id = AgentId.make(
        yield* caw(["agent", "add", "Research", "--description", " Finds papers on GPUs. "]),
      );

      const listed = (description: string) =>
        [`${id}  Research  default`, `  ${description}`, `  Workspace: ${home.workspace(id)}`].join(
          "\n",
        );

      expect(yield* caw(["agent", "list"])).toBe(listed("Finds papers on GPUs."));
      expect(
        yield* caw(["agent", "set", "--agent", id, "--description", "Summarises GPU papers."]),
      ).toBe(`Description of ${id} is now: Summarises GPU papers.`);
      expect(yield* caw(["agent", "list"])).toBe(listed("Summarises GPU papers."));

      const refused = yield* Effect.exit(
        caw(["agent", "set", "--agent", id, "--description", "One line\nand another"]),
      );

      const tooLong = yield* Effect.exit(
        caw(["agent", "add", "Verbose", "--description", "x".repeat(201)]),
      );

      expect(Exit.isFailure(refused)).toBe(true);
      expect(Exit.isFailure(tooLong)).toBe(true);
      expect(yield* caw(["agent", "list"])).toBe(listed("Summarises GPU papers."));
    }).pipe(Effect.provide(server), Effect.scoped),
  );

  it.effect("starts a new Session after the Agent's profile changes", () =>
    Effect.gen(function* () {
      const channel = yield* makeFakeChannel;
      const harness = yield* makeFakeHarness;
      const home = yield* CawHome;

      yield* startPlugins(channel, harness);
      yield* DaemonLifecycle.use((daemon) => daemon.markReady);
      yield* channel.say(message("dm", "m1", "hi", dm));
      yield* eventually(Effect.map(Ref.get(channel.sent), (sent) => sent.length === 1));

      const inDm = Option.some((yield* conversationOf("dm")).id);
      const agentId = (yield* conversationOf("dm")).agentId;

      expect(yield* caw(["agent", "set", "--profile", "fast", "--name", "Helper"], inDm)).toBe(
        [
          `Name of ${agentId} is now Helper.`,
          `Profile of ${agentId} is now fast; the next message in each of its conversations starts a new Session.`,
        ].join("\n"),
      );
      expect(yield* caw(["agent", "list"])).toBe(
        `${agentId}  Helper  fast\n  Workspace: ${home.workspace(agentId)}`,
      );

      yield* channel.say(message("dm", "m2", "again", dm));
      yield* sessionCount(harness, 2);

      const [, second] = yield* Ref.get(harness.sessions);

      expect(second?.request.start._tag).toBe("New");
      expect(second?.request.profile.name).toBe("fast");
    }).pipe(Effect.provide(server), Effect.scoped),
  );

  it.effect("writes the core skill and the caw shim into each Session's environment", () =>
    Effect.gen(function* () {
      const channel = yield* makeFakeChannel;
      const harness = yield* makeFakeHarness;
      const home = yield* CawHome;

      yield* writeAgentFiles(["/opt/caw/bin/caw"]);
      yield* startPlugins(channel, harness);
      yield* DaemonLifecycle.use((daemon) => daemon.markReady);
      yield* channel.say(message("dm", "m1", "hi", dm));
      yield* eventually(Effect.map(Ref.get(harness.sessions), (all) => all.length === 1));

      const [session] = yield* Ref.get(harness.sessions);

      expect(session?.request.env["PATH"]?.split(":")[0]).toBe(home.binDir);
      expect(session?.request.skillDirs[0]).toBe(home.skillDir);

      const shim = yield* Effect.promise(() => Bun.file(NodePath.join(home.binDir, "caw")).text());

      const skill = yield* Effect.promise(() =>
        Bun.file(NodePath.join(home.skillDir, "skills", "caw", "SKILL.md")).text(),
      );

      expect(shim).toContain(`exec '/opt/caw/bin/caw' "$@"`);
      expect(skill).toContain("Run `caw guide`");
    }).pipe(Effect.provide(server), Effect.scoped),
  );

  it.effect("lists Event kinds, logs custom Events and shows the newest first", () =>
    Effect.gen(function* () {
      const harness = yield* makeFakeHarness;

      yield* startHarnessWith(harness, [mailPlugin]);
      yield* DaemonLifecycle.use((daemon) => daemon.markReady);

      const kinds = yield* caw(["event", "kinds"]);

      expect(kinds).toContain(
        "core.turn_ended  An Agent's Turn ended, in a Conversation or in the background",
      );
      expect(kinds).toContain(
        [
          "mail.received  An email arrived",
          "  from     The sender",
          "  subject  The subject line",
        ].join("\n"),
      );
      expect(kinds).toMatch(/^custom\.\*  /m);

      expect(yield* caw(["event", "list"])).toBe("No Events logged.");
      expect(yield* caw(["event", "emit", "ping", "--data", '{"n":1}'])).toBe(
        "Logged custom.ping as Event 1.",
      );
      expect(yield* caw(["event", "emit", "backup_done", "--key", "nightly"])).toBe(
        "Logged custom.backup_done as Event 2.",
      );
      expect(yield* caw(["event", "emit", "backup_done", "--key", "nightly"])).toBe(
        "custom.backup_done with key nightly is already logged.",
      );
      expect(yield* caw(["event", "list"])).toBe(
        [
          "2  custom.backup_done  1970-01-01T00:00:00.000Z  {}",
          '1  custom.ping  1970-01-01T00:00:00.000Z  {"n":1}',
        ].join("\n"),
      );
      expect(yield* caw(["event", "list", "--type", "custom.ping", "--limit", "1"])).toBe(
        '1  custom.ping  1970-01-01T00:00:00.000Z  {"n":1}',
      );

      expect(Exit.isFailure(yield* Effect.exit(caw(["event", "emit", "Bad-Name"])))).toBe(true);
      expect(
        Exit.isFailure(yield* Effect.exit(caw(["event", "emit", "ping", "--data", "{oops"]))),
      ).toBe(true);
      expect(Exit.isFailure(yield* Effect.exit(caw(["event", "list", "--limit", "101"])))).toBe(
        true,
      );
    }).pipe(Effect.provide(server), Effect.scoped),
  );
});
