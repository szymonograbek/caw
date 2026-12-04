import { ConfigProvider, Context, Effect, Layer, Option } from "effect";
import { HostFiles } from "./host-files.ts";
import { parseDotEnv } from "./env-file.ts";
import { CawHome } from "./caw-home.ts";

/**
 * The daemon's environment: `<home>/.env` overlaid by the process environment.
 * Sessions inherit it, and every `Config` read in the daemon resolves against it.
 */
export class DaemonEnvironment extends Context.Service<
  DaemonEnvironment,
  { readonly vars: Readonly<Record<string, string>> }
>()("@caw/core/DaemonEnvironment") {
  /** `process` holds the variables Bun started with; this is the one place core reads them. */
  static readonly layer = Layer.effect(
    DaemonEnvironment,
    Effect.gen(function* () {
      const files = yield* HostFiles;
      const home = yield* CawHome;
      const contents = yield* files.readText(home.envFile);

      return { vars: { ...parseDotEnv(Option.getOrElse(contents, () => "")), ...processVars() } };
    }).pipe(Effect.orDie),
  );

  /** Makes `Config` reads (plugin secrets and settings such as `CAW_WEB_PORT`) see the `.env` file. */
  static readonly configProvider = Layer.unwrap(
    DaemonEnvironment.useSync(({ vars }) =>
      ConfigProvider.layer(ConfigProvider.fromEnv({ env: { ...vars } })),
    ),
  );
}

const processVars = (): Record<string, string> =>
  Object.fromEntries(
    Object.entries(process.env).flatMap(([key, value]) =>
      value === undefined ? [] : [[key, value] as const],
    ),
  );
