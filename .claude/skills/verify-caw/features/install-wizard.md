# Install wizard

`caw install` is the first-run setup. It walks through the Channel (web, which asks nothing), the Harness and its model, effort and Claude Code settings (saved as the `default` profile), feature plugins (all on except executor), and whether to start Caw at login. Yes writes and loads this home's launchd agent or systemd unit; No starts the daemon in the background. It ends with Caw running. Every prompt has a flag, so it also runs non-interactively.

## Sub-features

- `install-flags` is the full setup from flags (what `V setup` runs).
- `install-interactive` is the prompted flow in a terminal.

## How to get to it (user POV)

- `caw install` in a terminal, then `caw web` for the app's address.

## Driving it

Preconditions: a fresh home. Point `CAW_HOME` at a new temp directory and set `CAW_WEB_PORT=0`, instead of using the checkout's `.caw-dev`.

- **Flags.** `CAW_HOME=<tmp> CAW_WEB_PORT=0 bun packages/cli/src/main.ts install --yes --channel web --harness claude --model sonnet --no-service`. The output shows `Caw serves the web app on this computer only.`, the features `memory, transcript, scheduler, triggers, profiles, dream`, `No` under `Start Caw at login?`, `Caw is running (pid N)` and `Caw is set up. Say hello through the Web Channel.` Then `CAW_HOME=<tmp> bun packages/cli/src/main.ts status` lists every plugin `running` except `executor  disabled`, and `... web` prints `app http://caw.localhost:<port>`.
- **Interactive.** Run it in a PTY: `CAW_HOME=<tmp> CAW_WEB_PORT=0 script -q /dev/null bun packages/cli/src/main.ts install`. Each step waits for a choice. Ctrl-C prints `Setup cancelled.` and exits 1.
- **Clean up.** `CAW_HOME=<tmp> bun packages/cli/src/main.ts stop`, then delete `<tmp>`.

## Gotchas

- Pass `--no-service` (or answer No) on a shared machine. With Yes, each home gets its own service label, but it still starts at the person's login.
- `caw web` prints the bearer token on its `token` line. Read only the `app` line.
