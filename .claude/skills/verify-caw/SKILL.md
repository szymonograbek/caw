---
name: verify-caw
description: Use to prove a Caw change works end to end in the running app, after changing its Sessions, plugins, web client, CLI or install, or when asked to run, launch, smoke-test or verify Caw. Launches this checkout's daemon and drives the web app in the person's browser.
---

# Verify Caw

This skill owns launching this checkout's Caw daemon and proving a change through the web app, the way a person uses it.

Caw is a daemon. People talk to its Agents in the web app, which the web Channel serves. Each Agent runs on Claude and controls Caw through the `caw` CLI. You verify a change by doing what a person does in the web app, then checking what Caw stored through the web Channel's API and the CLI.

`V` below is `.claude/skills/verify-caw/scripts/caw-verify.sh`. It reads this checkout's `CAW_HOME` (`.caw-dev/`) from `.env.local`, so it never touches the person's own `~/.caw`. Run every `caw` command as `V caw <args>`: a bare `caw` or `bun packages/cli/src/main.ts` reaches the person's real Caw.

## Set up and launch

1. First time in a checkout, run `V setup`. It runs `dev:setup`, builds the web client, then installs with the web Channel, Claude on `sonnet`, the default plugins and no login service, and starts the daemon. It needs no secrets. It ends with `Caw is set up.`
2. Run `V launch`. It rebuilds the web client, starts the daemon when it is down (output in `$CAW_HOME/start.out`) and returns once every enabled plugin is `running`. It prints `caw status` and the app's address.

After changing `packages/web`, run `V launch` and reload the tab. After changing anything the daemon runs (`packages/core`, `packages/cli`, `plugins/*`), run `V stop`, then `V launch`.

## Doctor

`V doctor` is read-only. It reports `CAW_HOME`, `caw status`, whether every enabled plugin runs, whether executor is disabled, the profiles, the app's address and the main Agent's chat page. Fix anything other than all plugins running, `executor: disabled` and `default  harness=claude  model=sonnet` before you drive. Run it first whenever something looks off.

## Drive the web app

Use the `browse` MCP tools (`mcp__browse__tabs`, `mcp__browse__execute`; load them with ToolSearch) in the `dia-personal` browser.

- Open the main Agent's chat in a tab with a fixed id: `mcp__browse__tabs {action:"new", id:"caw-web", browser:"dia-personal", keepOpen:true, url:"<V url main>"}`. Pass `tab: "caw-web"` to every `execute`.
- Find controls with `await snapshot()` and its refs, or by role and accessible name as listed here.
- Prefix every message with `[caw e2e N]`, with N unique within the run.
- Send a message:
  ```js
  await page.getByRole("textbox", { name: "Message Caw" }).click();
  await page.keyboard.type("[caw e2e 1] say hi");
  await page.keyboard.press("Enter");
  ```
- Wait for the reply. While a Turn runs, the page shows a `status` named `Caw is working` and a `Stop` button in place of `Send`:
  ```js
  const working = page.getByRole("status", { name: /is working/ });
  await working.waitFor({ state: "visible", timeout: 10000 }).catch(() => {});
  await working.waitFor({ state: "hidden", timeout: 120000 });
  ```
- Read the chat with `await snapshot({ within: "main", mode: "aria" })`. Each message is a `paragraph` in order, yours included. The default snapshot shows your messages only as `You`.
- Notices, such as `Started a new session.` and `Stopped.`, appear as a `status` with a `Dismiss` button.
- Navigate with the top bar: links `Home` and `Pages`, and the button `Chat with <Agent>`, whose menu lists each Agent as a `menuitemradio` plus `New agent`. An Agent's chat lives at `/agents/<agent id>`.

`features/README.md` maps each user-facing feature to its recipe. Drive every entry point it lists for the feature you are proving.

## Check what Caw stored

- `V messages [agent-id] [n]` prints an Agent's last n messages as `<seq>\t<role>\t<text>`. It defaults to the main Agent and 10.
- `V api <path>` reads any web Channel endpoint with its token, such as `/agents`, `/pages`, `/pages/<id>` or `/dashboard`. `V caw guide web` lists them.
- `V caw <args>` runs the CLI on this checkout: `status`, `agent list`, `memory export`, `schedule list --all`, `page list`, `logs`.
- Sessions: `sqlite3 "$CAW_HOME/caw.db" "select status, profile, agent_id from sessions order by rowid desc limit 3"`.
- On failure: `tail -50 "$CAW_HOME/logs/caw.log"`. Logs are JSON lines annotated with `plugin`, `sessionId` and the request.

## Evidence

Proof is the person's action, what the page showed, and the stored effect.

- Take a screenshot after the reply: `await page.screenshot({ path: "caw-e2e-N.png" })`. It saves in the browse relay's temp folder and returns the absolute `path`. Move that file to `$CAW_HOME/evidence/`.
- Keep the `V messages` or `V api` output that shows your message and the reply.
- Keep the CLI or SQL view of the side effect, such as the memory export, the schedule list or the sessions row.

Drive the real path: a message typed in the web app, not a `curl` POST or an SQL insert. The Harness is real Claude on the default profile.

## Clean up

- Close the tab you opened: `mcp__browse__tabs {action:"close", tab:"caw-web"}`.
- `V stop` stops this checkout's daemon through its own socket and leaves `.caw-dev/` (db, logs, evidence) in place.
- To start from empty state, run `V stop`, then `rm -rf "$CAW_HOME/caw.db"* "$CAW_HOME/agents" "$CAW_HOME/data"`, then `V setup`. The database holds the install's choices, so `V launch` alone is not enough.

Run `V` without arguments for every subcommand.
