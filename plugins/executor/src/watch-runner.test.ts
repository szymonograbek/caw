import * as Fs from "node:fs";
import * as Os from "node:os";
import * as NodePath from "node:path";
import { SqliteClient } from "@effect/sql-sqlite-bun";
import { describe, expect, it } from "@effect/vitest";
import { Array, DateTime, Effect, Exit, Layer, Option, PubSub, Ref, Stream } from "effect";
import { TestClock } from "effect/testing";
import type { EventName } from "@gloaming/caw-plugin-sdk/event-log";
import { EventSeq, eventType, LoggedEvent } from "@gloaming/caw-plugin-sdk/event-log";
import type { CliCommand, CliContext, PluginMessage } from "@gloaming/caw-plugin-sdk/plugin";
import { Caw, PluginContext } from "@gloaming/caw-plugin-sdk/plugin";
import executor from "./index.ts";
import type { Tools } from "./testing/fake-executor.ts";
import { fakeExecutor } from "./testing/fake-executor.ts";
import { makeMailbox, me } from "./testing/fake-gmail.ts";
import { watchesLayer } from "./watches-layer.ts";

const outside: CliContext = { conversationId: Option.none(), agentId: Option.none(), cwd: "/" };

/** Waits on the real clock until `check` holds (2 s at most): runs await real promises. */
const eventually = <E, R>(check: Effect.Effect<boolean, E, R>) =>
  Effect.flatMap(check, (holds) =>
    holds
      ? Effect.void
      : TestClock.withLive(Effect.sleep("5 millis")).pipe(
          Effect.andThen(Effect.fail("condition never held")),
        ),
  ).pipe(Effect.retry({ times: 400 }), Effect.orDie);

/** Gives the Plugin's fiber a moment on the real clock, to show that nothing happens. */
const settle = TestClock.withLive(Effect.sleep("50 millis"));

/**
 * Starts the Plugin as core would, with Executor's tools faked by `tools`
 * and an Event log that drops a key it already holds.
 */
const startPlugin = (tools: Tools) =>
  Effect.gen(function* () {
    const commands: Array<CliCommand> = [];
    const logged = yield* Ref.make<ReadonlyArray<LoggedEvent & { readonly key: string }>>([]);
    const crashOnPublish = yield* Ref.make(false);
    const fake = yield* fakeExecutor(tools);
    const unused = Effect.die("not used by the executor plugin");

    const caw = Layer.succeed(Caw)({
      registerChannel: () => unused,
      registerHarness: () => unused,
      registerTool: () => unused,
      registerInterceptor: () => unused,
      registerCliCommand: (command) => Effect.sync(() => commands.push(command)),
      registerProfiles: () => unused,
      events: Stream.empty,
      bus: yield* PubSub.unbounded<PluginMessage>(),
      conversation: () => unused,
      agents: unused,
      agent: () => unused,
      createAgent: () => unused,
      purpose: () => unused,
      setPurpose: () => unused,
      bindConversation: () => unused,
      send: () => unused,
      deliverTask: () => unused,
      runBackgroundTurn: () => unused,
      answer: () => unused,
      eventLog: { after: () => Stream.die("not used by the executor plugin"), latest: unused },
    });

    const publishEvent = (name: EventName, data: LoggedEvent["data"], key: string) =>
      Effect.gen(function* () {
        if (yield* Ref.getAndSet(crashOnPublish, false)) {
          return yield* Effect.die("the daemon crashed");
        }

        const type = eventType(executor.name, name);
        const all = yield* Ref.get(logged);

        if (all.some((event) => event.type === type && event.key === key)) {
          return Option.none();
        }

        const event = Object.assign(
          new LoggedEvent({
            seq: EventSeq.make(all.length + 1),
            type,
            data,
            at: yield* DateTime.now,
          }),
          { key },
        );

        yield* Ref.set(logged, [...all, event]);

        return Option.some(event);
      });

    const pluginContext = Layer.succeed(PluginContext)({
      name: executor.name,
      dataDir: "/nonexistent",
      get: () => unused,
      set: () => unused,
      publishEvent: (name, data, options) => publishEvent(name, data, options?.key ?? ""),
    });

    yield* Effect.forEach(executor.migrations, (migration) => migration.run);
    yield* Layer.build(
      watchesLayer(fake.layer).pipe(Layer.provide(Layer.merge(caw, pluginContext))),
    );

    const command = Effect.fromOption(Array.head(commands)).pipe(Effect.orDie);

    /** `caw executor ...args`, run where `context` says. */
    const cliIn = (context: CliContext, args: ReadonlyArray<string>) =>
      Effect.flatMap(command, (found) => found.run(args, context));

    /** `caw executor ...args`. */
    const cli = (...args: ReadonlyArray<string>) => cliIn(outside, args);

    const runs = Effect.map(fake.programs, (programs) => programs.length);

    return {
      cli,
      cliIn,
      logged: Ref.get(logged),
      runs,
      /** Waits until the Executor ran `count` programs in all. */
      ranTimes: (count: number) => eventually(Effect.map(runs, (done) => done >= count)),
      setDown: fake.setDown,
      /** The next publish dies, as a crash between two Events would. */
      crashNextPublish: Ref.set(crashOnPublish, true),
    };
  });

const sqlite = SqliteClient.layer({ filename: ":memory:" });

describe("executor Watches", () => {
  it.effect("a gmail-inbox Watch records the inbox first, then publishes each new email once", () =>
    Effect.gen(function* () {
      const mailbox = makeMailbox();
      const plugin = yield* startPlugin(mailbox.tools);

      const added = yield* plugin.cli(
        "watch",
        "add",
        "inbox",
        "--template",
        "gmail-inbox",
        "--param",
        `account=${me}`,
      );

      expect(added).toContain("executor.inbox");

      yield* plugin.ranTimes(1);
      yield* settle;

      expect(yield* plugin.logged).toEqual([]);

      const [first, second] = [...mailbox.receive(), ...mailbox.receive()];
      yield* TestClock.adjust("60 seconds");
      yield* plugin.ranTimes(2);
      yield* eventually(Effect.map(plugin.logged, (all) => all.length === 2));

      const logged = yield* plugin.logged;
      expect(logged.map((event) => [event.type, event.key])).toEqual([
        ["executor.inbox", `${me}:${first}`],
        ["executor.inbox", `${me}:${second}`],
      ]);
      expect(logged[0]?.data).toMatchObject({
        account: me,
        messageId: first,
        subject: `Hello ${first}`,
      });

      const rerun = yield* plugin.cli("watch", "run", "inbox");
      expect(rerun).toBe("Published no Events.");
    }).pipe(Effect.provide(sqlite)),
  );

  it.effect("a failed run keeps the state, so mail that arrived meanwhile is published later", () =>
    Effect.gen(function* () {
      const mailbox = makeMailbox();
      const plugin = yield* startPlugin(mailbox.tools);

      yield* plugin.cli(
        "watch",
        "add",
        "inbox",
        "--template",
        "gmail-inbox",
        "--param",
        `account=${me}`,
      );
      yield* plugin.ranTimes(1);
      yield* settle;

      const [missed] = mailbox.receive();
      yield* plugin.setDown(true);
      yield* TestClock.adjust("60 seconds");
      yield* plugin.ranTimes(2);
      yield* settle;

      expect(yield* plugin.logged).toEqual([]);
      expect(yield* plugin.cli("watch", "list")).toContain(
        "last run failed: executor exited with 1",
      );

      yield* plugin.setDown(false);
      yield* TestClock.adjust("60 seconds");
      yield* eventually(Effect.map(plugin.logged, (all) => all.length === 1));

      expect((yield* plugin.logged).map((event) => event.key)).toEqual([`${me}:${missed}`]);
      expect(yield* plugin.cli("watch", "list")).not.toContain("failed");
    }).pipe(Effect.provide(sqlite)),
  );

  it.effect("saves the state only after publishing, so a crash in between repeats no Event", () =>
    Effect.gen(function* () {
      const mailbox = makeMailbox();
      const plugin = yield* startPlugin(mailbox.tools);

      yield* plugin.cli(
        "watch",
        "add",
        "inbox",
        "--template",
        "gmail-inbox",
        "--param",
        `account=${me}`,
      );
      yield* plugin.ranTimes(1);
      yield* settle;

      const [first, second] = [...mailbox.receive(), ...mailbox.receive()];
      yield* plugin.crashNextPublish;
      const crashed = yield* Effect.exit(plugin.cli("watch", "run", "inbox"));
      expect(Exit.isFailure(crashed)).toBe(true);
      expect(yield* plugin.cli("watch", "list")).toContain("last run failed: The run crashed");

      const rerun = yield* plugin.cli("watch", "run", "inbox");
      expect(rerun).toContain("Published 2 Events");

      const again = yield* plugin.cli("watch", "run", "inbox");
      expect(again).toBe("Published no Events.");
      expect((yield* plugin.logged).map((event) => event.key)).toEqual([
        `${me}:${first}`,
        `${me}:${second}`,
      ]);
    }).pipe(Effect.provide(sqlite)),
  );

  it.effect("runs a program from a file with its last state, and drops a repeated key", () =>
    Effect.gen(function* () {
      const plugin = yield* startPlugin({});
      const directory = Fs.mkdtempSync(NodePath.join(Os.tmpdir(), "caw-executor-"));
      Fs.writeFileSync(
        NodePath.join(directory, "count.js"),
        `const n = (state ?? 0) + 1;
return { events: [{ key: "n" + Math.min(n, 2), data: { n } }], state: n };`,
      );

      const added = yield* plugin.cliIn({ ...outside, cwd: directory }, [
        "watch",
        "add",
        "count",
        "--program",
        "count.js",
        "--every",
        "600",
      ]);

      expect(added).toContain("executor.count");

      yield* plugin.ranTimes(1);
      const second = yield* plugin.cli("watch", "run", "count");
      const third = yield* plugin.cli("watch", "run", "count");

      expect(second).toMatch(/^Published 1 Events:\n#2 executor\.count \{"n":2\}$/);
      expect(third).toBe("Published no Events.\n1 more were already logged.");
    }).pipe(Effect.provide(sqlite)),
  );

  it.effect("a program that returns another shape fails the run and keeps the state", () =>
    Effect.gen(function* () {
      const plugin = yield* startPlugin({});
      const directory = Fs.mkdtempSync(NodePath.join(Os.tmpdir(), "caw-executor-"));
      const file = NodePath.join(directory, "bad.js");
      Fs.writeFileSync(file, "return 5;");

      yield* plugin.cli("watch", "add", "bad", "--program", file, "--every", "600");

      const error = yield* Effect.flip(plugin.cli("watch", "run", "bad"));
      expect(error.message).toContain("must return { events");
    }).pipe(Effect.provide(sqlite)),
  );

  it.effect("a removed Watch stops running without a restart", () =>
    Effect.gen(function* () {
      const mailbox = makeMailbox();
      const plugin = yield* startPlugin(mailbox.tools);

      yield* plugin.cli(
        "watch",
        "add",
        "inbox",
        "--template",
        "gmail-inbox",
        "--param",
        `account=${me}`,
      );
      yield* plugin.ranTimes(1);
      expect(yield* plugin.cli("watch", "remove", "inbox")).toBe("Removed Watch inbox.");

      yield* TestClock.adjust("10 minutes");
      yield* settle;

      expect(yield* plugin.runs).toBe(1);
      expect(yield* plugin.cli("watch", "list")).toBe("No Watches.");
    }).pipe(Effect.provide(sqlite)),
  );

  it.effect(
    "refuses a name that is not an Event name, an unknown template and a missing param",
    () =>
      Effect.gen(function* () {
        const plugin = yield* startPlugin({});

        const add = (...args: ReadonlyArray<string>) =>
          Effect.flip(plugin.cli("watch", "add", ...args)).pipe(
            Effect.map((error) => error.message),
          );

        expect(
          yield* add("Bad-Name", "--template", "gmail-inbox", "--param", "account=a@b.c"),
        ).toContain("Bad-Name");
        expect(yield* add("inbox", "--template", "outlook")).toContain("No template outlook");
        expect(yield* add("inbox", "--template", "gmail-inbox")).toContain("--param account=");
        expect(yield* add("inbox")).toContain("Pass --template <name> or --program <file>");
      }).pipe(Effect.provide(sqlite)),
  );
});
