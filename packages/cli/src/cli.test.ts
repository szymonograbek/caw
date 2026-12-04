import * as Fs from "node:fs/promises";
import * as NodeOs from "node:os";
import * as NodePath from "node:path";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Schedule } from "effect";

const main = NodePath.join(import.meta.dirname, "main.ts");

interface Run {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
}

/** A fresh `CAW_HOME` (also `HOME` and the cwd, so no checkout `.env` loads), removed with the scope. */
const temporaryHome = Effect.acquireRelease(
  Effect.promise(() => Fs.mkdtemp(NodePath.join(NodeOs.tmpdir(), "caw-cli-"))),
  (path) => Effect.promise(() => Fs.rm(path, { recursive: true, force: true })),
);

const environment = (home: string, extra: Record<string, string> = {}) => ({
  PATH: process.env["PATH"] ?? "/usr/bin:/bin",
  HOME: home,
  CAW_HOME: home,
  ...extra,
});

/** Runs the real `caw` binary to completion. */
const caw = (home: string, argv: ReadonlyArray<string>, extra: Record<string, string> = {}) =>
  Effect.promise(async (): Promise<Run> => {
    const child = Bun.spawn([process.execPath, main, ...argv], {
      cwd: home,
      env: environment(home, extra),
      stdout: "pipe",
      stderr: "pipe",
    });

    const [code, stdout, stderr] = await Promise.all([
      child.exited,
      child.stdout.text(),
      child.stderr.text(),
    ]);

    return { code, stdout: stdout.trim(), stderr: stderr.trim() };
  });

/** `caw start` in the background with `extra` env; killed with the scope. */
const startDaemon = (home: string, extra: Record<string, string> = {}) =>
  Effect.gen(function* () {
    yield* Effect.acquireRelease(
      Effect.sync(() =>
        Bun.spawn([process.execPath, main, "start"], {
          cwd: home,
          env: environment(home, extra),
          stdout: "ignore",
          stderr: "ignore",
        }),
      ),
      (child) => Effect.sync(() => child.kill()),
    );

    yield* caw(home, ["status"]).pipe(
      Effect.filterOrFail((run) => run.code === 0),
      Effect.retry({ schedule: Schedule.spaced("100 millis"), times: 100 }),
      Effect.orDie,
    );
  });

describe("caw", () => {
  it.live(
    "says the daemon is not running, and still serves the guide without it",
    () =>
      Effect.gen(function* () {
        const home = yield* temporaryHome;

        const status = yield* caw(home, ["status"]);
        const forwarded = yield* caw(home, ["profile", "list"]);
        const guide = yield* caw(home, ["guide"]);
        const page = yield* caw(home, ["guide", "schedule"]);
        const unknownTopic = yield* caw(home, ["guide", "nope"]);

        expect(status).toMatchObject({ code: 1, stderr: `Caw is not running (home ${home}).` });
        expect(forwarded).toMatchObject({
          code: 1,
          stderr: "Caw is not running. Start it with `caw start`.",
        });
        expect(guide.code).toBe(0);

        for (const topic of [
          "overview",
          "install",
          "conversation",
          "plugins",
          "schedule",
          "memory",
          "transcript",
        ]) {
          expect(guide.stdout).toMatch(new RegExp(`^  ${topic} `, "m"));
        }

        expect(page.stdout).toMatch(/^schedule: /);
        expect(unknownTopic).toMatchObject({
          code: 1,
          stderr: 'No guide topic "nope". Run `caw guide` to list topics.',
        });
      }).pipe(Effect.scoped),
    30_000,
  );

  it.live(
    "forwards commands to a running daemon, which keeps running when a plugin fails",
    () =>
      Effect.gen(function* () {
        const home = yield* temporaryHome;

        // An invalid port makes the web Plugin fail to start.
        yield* startDaemon(home, { CAW_WEB_PORT: "not-a-port" });

        const again = yield* caw(home, ["start"]);
        const status = yield* caw(home, ["status"]);

        const added = yield* caw(home, [
          "profile",
          "add",
          "--harness",
          "claude",
          "--model",
          "sonnet",
          "default",
        ]);

        const disabled = yield* caw(home, ["plugin", "disable", "web"]);
        const listed = yield* caw(home, ["plugin", "list"]);
        const unknown = yield* caw(home, ["nope"]);

        const outside = yield* caw(home, ["conversation", "show"], {
          CAW_CONVERSATION_ID: "c-missing",
        });

        const fromShim = yield* Effect.promise(() =>
          Bun.spawn([NodePath.join(home, "bin", "caw"), "status"], {
            cwd: home,
            env: { PATH: "/usr/bin:/bin" },
            stdout: "pipe",
          }).stdout.text(),
        );

        const stopped = yield* caw(home, ["stop"]);
        const after = yield* caw(home, ["status"]);

        expect(again).toMatchObject({ code: 1 });
        expect(again.stderr).toMatch(/^Caw is already running \(pid \d+\)\.$/);
        expect(status.code).toBe(0);
        expect(status.stdout).toMatch(/web +failed: .*CAW_WEB_PORT/);
        expect(status.stdout).toMatch(/claude +running/);
        expect(added).toMatchObject({
          code: 0,
          stdout: "Saved profile default  harness=claude  model=sonnet",
        });
        expect(disabled.code).toBe(0);
        expect(listed.stdout).toMatch(/^web +disabled +\(built in\)$/m);
        expect(unknown).toMatchObject({ code: 1, stderr: "Unknown command: nope" });
        expect(outside).toMatchObject({ code: 1, stderr: "No conversation c-missing." });
        expect(fromShim).toMatch(/^Caw is running/);
        expect(stopped).toMatchObject({ code: 0, stdout: "Caw stopped." });
        expect(after.code).toBe(1);
      }).pipe(Effect.scoped),
    30_000,
  );
});
