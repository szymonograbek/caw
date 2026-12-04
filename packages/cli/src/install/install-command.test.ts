import { Database } from "bun:sqlite";
import * as Fs from "node:fs/promises";
import * as NodeOs from "node:os";
import * as NodePath from "node:path";
import { BunServices } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { OfflineHost } from "@caw/core/offline-host";
import { CawHome } from "@caw/core/caw-home";
import { DaemonStatus } from "@caw/core/caw-rpcs";
import { ConfigProvider, DateTime, Effect, Exit, Layer, Option, Ref, Schema } from "effect";
import { HttpClient } from "effect/http";
import { runLocal } from "../cli.ts";
import { Daemon, DaemonNotRunning } from "../daemon.ts";
import { Invocation } from "../invocation.ts";
import { Processes } from "./processes.ts";
import { WizardUi } from "./wizard-ui.ts";

const temporaryHome = Effect.acquireRelease(
  Effect.promise(() => Fs.mkdtemp(NodePath.join(NodeOs.tmpdir(), "caw-install-"))),
  (path) => Effect.promise(() => Fs.rm(path, { recursive: true, force: true })),
);

/** The web Channel's setup checks nothing online, so a request is a bug. */
const offline = HttpClient.make((request) =>
  Effect.die(`Setup sent an unexpected request to ${request.url}`),
);

const printed: Array<string> = [];
const ran: Array<string> = [];

const running = new DaemonStatus({
  pid: 4242,
  startedAt: DateTime.makeUnsafe(0),
  plugins: [],
  liveSessions: 0,
});

const record = (line: string) =>
  Effect.sync(() => {
    ran.push(line);
  });

/**
 * A daemon and the processes that start it, sharing whether it runs. Like
 * launchd: `bootout` fails when nothing is loaded, the service stays held for
 * two `print` checks after `bootout`, and `bootstrap` fails with 5 while it is held.
 */
const fakeCaw = (alreadyRunning: boolean, serviceLoaded: boolean) =>
  Layer.unwrap(
    Effect.gen(function* () {
      const status = yield* Ref.make(alreadyRunning ? Option.some(running) : Option.none());
      const loaded = yield* Ref.make(serviceLoaded);
      const releasing = yield* Ref.make(0);

      const held = Effect.zipWith(
        Ref.get(loaded),
        Ref.get(releasing),
        (on, left) => on || left > 0,
      );

      return Layer.merge(
        Layer.succeed(Daemon, {
          status: Ref.get(status),
          shutdown: Ref.get(status).pipe(
            Effect.filterOrFail(Option.isSome, () => new DaemonNotRunning()),
            Effect.andThen(record("Shutdown RPC")),
            Effect.andThen(Ref.set(status, Option.none())),
          ),
          run: () => Effect.die("The wizard forwarded a command."),
        }),
        Layer.succeed(Processes, {
          run: (command) =>
            Effect.gen(function* () {
              const verb = command[1];

              if (verb === "print") {
                const isHeld = yield* held;

                yield* Ref.update(releasing, (left) => Math.max(0, left - 1));

                return isHeld
                  ? { code: 0, output: "" }
                  : { code: 113, output: "Could not find service" };
              }

              yield* record(command.join(" "));

              if (verb === "bootout") {
                if (!(yield* Ref.get(loaded))) {
                  return { code: 5, output: "Boot-out failed: 5: Input/output error" };
                }

                yield* Ref.set(loaded, false);
                yield* Ref.set(releasing, 2);
                yield* Ref.set(status, Option.none());

                return { code: 0, output: "" };
              }

              if (verb === "bootstrap") {
                if (yield* held) {
                  return { code: 5, output: "Bootstrap failed: 5: Input/output error" };
                }

                yield* Ref.set(loaded, true);
                yield* Ref.set(status, Option.some(running));
              }

              return { code: 0, output: "" };
            }),
          startDetached: (command, env, output) =>
            Effect.andThen(
              record(`detached ${command.join(" ")} CAW_HOME=${env["CAW_HOME"]} >> ${output}`),
              Ref.set(status, Option.some(running)),
            ),
        }),
      );
    }),
  );

/** A user's home directory and the Caw home an install sets up. */
interface Homes {
  readonly user: string;
  readonly caw: string;
}

/** `caw <argv>` in this process, on `homes`, with the daemon faked and macOS as the platform. */
const caw = (
  homes: Homes,
  argv: ReadonlyArray<string>,
  alreadyRunning = false,
  serviceLoaded = false,
) =>
  runLocal(argv).pipe(
    Effect.provide(
      Layer.mergeAll(
        OfflineHost.standalone,
        CawHome.layer,
        fakeCaw(alreadyRunning, serviceLoaded),
        WizardUi.recording(printed),
        Layer.succeed(HttpClient.HttpClient, offline),
        Layer.succeed(Invocation, {
          cwd: homes.user,
          conversationId: Option.none(),
          agentId: Option.none(),
          platform: "darwin",
          cli: ["/usr/local/bin/bun", "/opt/caw/main.ts"],
          userId: Option.some(501),
        }),
        BunServices.layer,
      ).pipe(
        Layer.provideMerge(
          ConfigProvider.layer(
            ConfigProvider.fromEnv({
              env: {
                CAW_HOME: homes.caw,
                HOME: homes.user,
                PATH: "/usr/bin",
                CLAUDE_CONFIG_DIR: NodePath.join(homes.user, ".claude"),
              },
            }),
          ),
        ),
      ),
    ),
  );

/** Starts a test from nothing printed or run, in a fresh user home whose Caw home is the default `~/.caw`. */
const freshHome = Effect.gen(function* () {
  printed.length = 0;
  ran.length = 0;

  const user = yield* temporaryHome;

  return { user, caw: NodePath.join(user, ".caw") };
});

const launchAgents = (homes: Homes) => NodePath.join(homes.user, "Library", "LaunchAgents");

const exists = (path: string) =>
  Effect.promise(() =>
    Fs.access(path).then(
      () => true,
      () => false,
    ),
  );

/** The `default` profile's env and effort, as the profiles Plugin stored them. */
const defaultProfile = (home: string) => {
  const db = new Database(NodePath.join(home, "caw.db"), { readonly: true });

  const row = db
    .query<{ env_json: string; effort: string | null }, []>(
      "select env_json, effort from plugin_profiles_profiles where name = 'default'",
    )
    .get();

  db.close();

  return {
    env: Schema.decodeUnknownSync(
      Schema.fromJsonString(Schema.Record(Schema.String, Schema.String)),
    )(row?.env_json),
    effort: row?.effort,
  };
};

const pluginsTable = (home: string) => {
  const db = new Database(NodePath.join(home, "caw.db"), { readonly: true });
  const rows = db.query('select name, enabled from plugins order by "order"').all();

  db.close();

  return rows;
};

describe("caw install", () => {
  it.live("sets Caw up from flags alone and starts it at login", () =>
    Effect.gen(function* () {
      const homes = yield* freshHome;
      const env = NodePath.join(homes.caw, ".env");

      yield* Effect.promise(() => Fs.mkdir(homes.caw, { recursive: true }));
      yield* Effect.promise(() => Fs.writeFile(env, "# mine\nOTHER=1\n"));

      yield* caw(homes, [
        "install",
        "--yes",
        "--model",
        "sonnet",
        "--effort",
        "high",
        "--settings-sources",
        "user,local",
        "--plugins",
        "memory,profiles",
      ]);

      const plist = NodePath.join(launchAgents(homes), "caw.plist");

      expect(printed).toEqual([
        "Caw setup",
        "Channel: Web",
        "Web settings checked",
        "Caw serves the web app on this computer only.",
        "Harness: Claude",
        "Claude model: Sonnet",
        "Claude effort: High",
        "Claude Code settings to load: user, local",
        "Claude settings checked",
        expect.stringMatching(/^Claude Code: /),
        `Claude config: ${NodePath.join(homes.user, ".claude")}`,
        "Features: memory, profiles",
        "Saved them as the default profile (caw profile list)",
        "Start Caw at login?: Yes",
        `Wrote ${plist}`,
        "Caw is running (pid 4242)",
        "caw web  the web app's address, to say hello",
        "caw status  check on it",
        "caw guide  what it can do",
        "caw logs -f  follow its log",
        "Caw is set up. Say hello through the Web Channel.",
      ]);
      expect(ran).toEqual([
        "launchctl bootout gui/501/caw",
        `launchctl bootstrap gui/501 ${plist}`,
      ]);

      expect(yield* Effect.promise(() => Fs.readFile(env, "utf8"))).toBe("# mine\nOTHER=1\n");

      expect(defaultProfile(homes.caw)).toEqual({
        env: { CLAUDE_CONFIG_DIR: NodePath.join(homes.user, ".claude") },
        effort: "high",
      });
      expect(pluginsTable(homes.caw)).toEqual([
        { name: "web", enabled: 1 },
        { name: "claude", enabled: 1 },
        { name: "memory", enabled: 1 },
        { name: "transcript", enabled: 0 },
        { name: "scheduler", enabled: 0 },
        { name: "triggers", enabled: 0 },
        { name: "executor", enabled: 0 },
        { name: "profiles", enabled: 1 },
        { name: "dream", enabled: 0 },
      ]);

      const contents = yield* Effect.promise(() => Fs.readFile(plist, "utf8"));

      expect(contents).toContain(`<key>CAW_HOME</key>\n    <string>${homes.caw}</string>`);
      expect(contents).toContain(
        "<string>/usr/local/bin/bun</string>\n    <string>/opt/caw/main.ts</string>\n    <string>start</string>",
      );
    }).pipe(Effect.scoped),
  );

  it.live("restarts a running Caw through the service, so it picks up the new settings", () =>
    Effect.gen(function* () {
      const homes = yield* freshHome;

      yield* caw(homes, ["install", "--yes"], true);

      expect(ran).toEqual([
        "launchctl bootout gui/501/caw",
        "Shutdown RPC",
        `launchctl bootstrap gui/501 ${NodePath.join(launchAgents(homes), "caw.plist")}`,
      ]);
      expect(printed).toContain("Stopped the running Caw");
      expect(printed).toContain("Caw is running (pid 4242)");
    }).pipe(Effect.scoped),
  );

  it.live("reinstalls over a loaded service, waiting until launchd lets go of it", () =>
    Effect.gen(function* () {
      const homes = yield* freshHome;

      yield* caw(homes, ["install", "--yes"], true, true);

      expect(ran).toEqual([
        "launchctl bootout gui/501/caw",
        `launchctl bootstrap gui/501 ${NodePath.join(launchAgents(homes), "caw.plist")}`,
      ]);
      expect(printed).toContain("Caw is running (pid 4242)");
    }).pipe(Effect.scoped),
  );

  it.live("with --no-service, starts Caw in the background and writes no service", () =>
    Effect.gen(function* () {
      const homes = yield* freshHome;

      yield* caw(homes, ["install", "--yes", "--no-service"]);

      expect(ran).toEqual([
        `detached /usr/local/bin/bun /opt/caw/main.ts start CAW_HOME=${homes.caw} >> ${NodePath.join(homes.caw, "logs", "daemon.out")}`,
      ]);
      expect(printed).toContain("Start Caw at login?: No");
      expect(printed).toContain("Caw is running (pid 4242)");
      expect(yield* exists(NodePath.join(launchAgents(homes), "caw.plist"))).toBe(false);
    }).pipe(Effect.scoped),
  );

  it.live(
    "leaves the default Caw home's service alone when another home installs without one",
    () =>
      Effect.gen(function* () {
        const homes = yield* freshHome;
        const defaultPlist = NodePath.join(launchAgents(homes), "caw.plist");
        const other = { user: homes.user, caw: NodePath.join(homes.user, "work-caw") };

        yield* Effect.promise(() => Fs.mkdir(launchAgents(homes), { recursive: true }));
        yield* Effect.promise(() => Fs.writeFile(defaultPlist, "the default home's service"));

        yield* caw(other, ["install", "--yes", "--no-service"], false, true);

        expect(ran).toEqual([
          `detached /usr/local/bin/bun /opt/caw/main.ts start CAW_HOME=${other.caw} >> ${NodePath.join(other.caw, "logs", "daemon.out")}`,
        ]);
        expect(yield* Effect.promise(() => Fs.readFile(defaultPlist, "utf8"))).toBe(
          "the default home's service",
        );
      }).pipe(Effect.scoped),
  );

  it.live("gives another Caw home its own login service beside the default home's", () =>
    Effect.gen(function* () {
      const homes = yield* freshHome;
      const defaultPlist = NodePath.join(launchAgents(homes), "caw.plist");
      const other = { user: homes.user, caw: NodePath.join(homes.user, "work-caw") };

      yield* Effect.promise(() => Fs.mkdir(launchAgents(homes), { recursive: true }));
      yield* Effect.promise(() => Fs.writeFile(defaultPlist, "the default home's service"));

      yield* caw(other, ["install", "--yes"]);

      const written = (yield* Effect.promise(() => Fs.readdir(launchAgents(homes)))).filter(
        (name) => name !== "caw.plist",
      );

      expect(written).toEqual([expect.stringMatching(/^caw-[0-9a-f]{8}\.plist$/)]);

      const label = written[0]?.replace(/\.plist$/, "");
      const plist = NodePath.join(launchAgents(homes), `${label}.plist`);

      expect(ran).toEqual([
        `launchctl bootout gui/501/${label}`,
        `launchctl bootstrap gui/501 ${plist}`,
      ]);
      expect(yield* Effect.promise(() => Fs.readFile(plist, "utf8"))).toContain(
        `<key>Label</key>\n  <string>${label}</string>`,
      );
      expect(yield* Effect.promise(() => Fs.readFile(defaultPlist, "utf8"))).toBe(
        "the default home's service",
      );
    }).pipe(Effect.scoped),
  );

  it.live("keeps the label caw for the default Caw home", () =>
    Effect.gen(function* () {
      const homes = yield* freshHome;

      yield* caw(homes, ["install", "--yes"]);

      expect(yield* Effect.promise(() => Fs.readdir(launchAgents(homes)))).toEqual(["caw.plist"]);
      expect(
        yield* Effect.promise(() =>
          Fs.readFile(NodePath.join(launchAgents(homes), "caw.plist"), "utf8"),
        ),
      ).toContain("<key>Label</key>\n  <string>caw</string>");
    }).pipe(Effect.scoped),
  );

  it.live("enables every built-in feature except Executor under --yes", () =>
    Effect.gen(function* () {
      const homes = yield* freshHome;

      yield* caw(homes, ["install", "--yes"]);

      expect(printed).toContain(
        "Features: memory, transcript, scheduler, triggers, profiles, dream",
      );
      expect(pluginsTable(homes.caw)).toEqual([
        { name: "web", enabled: 1 },
        { name: "claude", enabled: 1 },
        { name: "memory", enabled: 1 },
        { name: "transcript", enabled: 1 },
        { name: "scheduler", enabled: 1 },
        { name: "triggers", enabled: 1 },
        { name: "executor", enabled: 0 },
        { name: "profiles", enabled: 1 },
        { name: "dream", enabled: 1 },
      ]);
    }).pipe(Effect.scoped),
  );

  it.live("fails with the Plugin's reason when an answer is rejected", () =>
    Effect.gen(function* () {
      const homes = yield* freshHome;

      expect(
        yield* Effect.exit(caw(homes, ["install", "--yes", "--settings-sources", "user,global"])),
      ).toEqual(
        Exit.fail(
          expect.objectContaining({
            message: "Unknown setting sources: global. Use any of user, project, local.",
          }),
        ),
      );
      expect(printed).toContain("Claude settings rejected");
      expect(ran).toEqual([]);
    }).pipe(Effect.scoped),
  );
});
