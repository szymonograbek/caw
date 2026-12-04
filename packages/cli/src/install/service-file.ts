import * as NodeCrypto from "node:crypto";
import * as NodePath from "node:path";
import { Match, Option } from "effect";

/** What the service runs: `<cli> start` with Caw's environment. */
export interface ServiceTarget {
  readonly userHome: string;
  readonly cawHome: string;
  /** The command that starts the CLI (see `Invocation.cli`). */
  readonly cli: ReadonlyArray<string>;
  /** Baked in, so the agent's shell finds the same tools as the installing shell. */
  readonly path: string;
  readonly userId: Option.Option<number>;
}

/** A service definition for this platform, and the commands that manage it. */
export interface ServiceFile {
  readonly path: string;
  readonly contents: string;
  /** Load the written file and start Caw. */
  readonly load: ReadonlyArray<ReadonlyArray<string>>;
  /** Stop Caw and unload the service; they fail when it is not loaded. */
  readonly unload: ReadonlyArray<ReadonlyArray<string>>;
  /**
   * Exits 0 while the service manager still holds the service. Unloading
   * finishes after `unload` returns (launchd refuses a new bootstrap until then).
   */
  readonly loaded: ReadonlyArray<string>;
  /** Where the service's output goes, e.g. to point at when Caw does not start. */
  readonly logs: string;
}

/**
 * The service's name, one per Caw home, so installing one home never unloads
 * or overwrites another home's service. The default home keeps the plain
 * `caw` it always had, so services installed before this rule still match.
 */
const labelOf = (target: ServiceTarget): string =>
  NodePath.resolve(target.cawHome) === NodePath.resolve(target.userHome, ".caw")
    ? "caw"
    : `caw-${NodeCrypto.createHash("sha256").update(NodePath.resolve(target.cawHome)).digest("hex").slice(0, 8)}`;

const xml = (value: string): string =>
  value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

const string = (value: string) => `<string>${xml(value)}</string>`;

const launchdPlist = (target: ServiceTarget): ServiceFile => {
  const label = labelOf(target);
  const path = NodePath.join(target.userHome, "Library", "LaunchAgents", `${label}.plist`);
  const log = NodePath.join(target.cawHome, "logs", "service.log");
  const domain = `gui/${Option.getOrElse(target.userId, () => 0)}`;

  return {
    path,
    contents: `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  ${string(label)}
  <key>ProgramArguments</key>
  <array>
    ${[...target.cli, "start"].map(string).join("\n    ")}
  </array>
  <key>EnvironmentVariables</key>
  <dict>
    <key>CAW_HOME</key>
    ${string(target.cawHome)}
    <key>PATH</key>
    ${string(target.path)}
  </dict>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>StandardOutPath</key>
  ${string(log)}
  <key>StandardErrorPath</key>
  ${string(log)}
</dict>
</plist>
`,
    load: [["launchctl", "bootstrap", domain, path]],
    unload: [["launchctl", "bootout", `${domain}/${label}`]],
    loaded: ["launchctl", "print", `${domain}/${label}`],
    logs: log,
  };
};

const quoted = (value: string): string =>
  `"${value.replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`;

const systemdUnit = (target: ServiceTarget): ServiceFile => {
  const label = labelOf(target);
  const path = NodePath.join(target.userHome, ".config", "systemd", "user", `${label}.service`);

  return {
    path,
    contents: `[Unit]
Description=Caw
After=network-online.target

[Service]
ExecStart=${[...target.cli, "start"].map(quoted).join(" ")}
Environment=${quoted(`CAW_HOME=${target.cawHome}`)} ${quoted(`PATH=${target.path}`)}
Restart=on-failure

[Install]
WantedBy=default.target
`,
    load: [
      ["systemctl", "--user", "daemon-reload"],
      ["systemctl", "--user", "enable", "--now", `${label}.service`],
    ],
    unload: [["systemctl", "--user", "stop", `${label}.service`]],
    loaded: ["systemctl", "--user", "is-active", "--quiet", `${label}.service`],
    logs: `journalctl --user -u ${label}`,
  };
};

/** `None` on a platform Caw has no service manager support for. */
export const serviceFile = (platform: string, target: ServiceTarget): Option.Option<ServiceFile> =>
  Match.value(platform).pipe(
    Match.when("darwin", () => Option.some(launchdPlist(target))),
    Match.when("linux", () => Option.some(systemdUnit(target))),
    Match.orElse(() => Option.none()),
  );
