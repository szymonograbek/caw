<img src="assets/icon.svg" width="64" height="64" alt="">

# caw

Caw lets you talk to Claude Code from your browser. You write in Caw's web app, and Claude Code works on your own computer and replies in the chat. Ask it to fix a build, read a file, keep notes on a page, or remind you of something later.

Caw runs as a small background daemon. It keeps one continuous chat per agent, so every conversation keeps its context between messages.

## Read this before you install

Caw gives Claude Code full access to the computer it runs on. Claude Code skips every permission prompt, and Caw has no sandbox. The web app listens only on this computer (127.0.0.1), but anyone who can open it here can make Claude Code run commands on your machine.

Run Caw only on a computer where you trust every user. For the reasons behind this design, see [ADR 0001](docs/adr/0001-unsandboxed-trusted-channels.md).

## Before you start

You need:

- macOS or Linux.
- [Bun](https://bun.sh) 1.4.4 or later.
- [Claude Code](https://claude.com/claude-code), installed and signed in, with `claude` on your `PATH`.

## Install Caw

1. Install the `caw` command with Bun:

   ```sh
   bun add -g @gloaming/caw
   ```

2. Run the setup wizard:

   ```sh
   caw install
   ```

   The wizard picks the web app as the Channel, sets up Claude Code, lets you pick features, and asks whether Caw should start at login. Every feature except Executor is on unless you turn it off.

When the wizard finishes, Caw is running. Run `caw web` and open its `app` address, `http://caw.localhost:2290` unless that port was taken, in a browser on the same computer. Write a message, and Caw replies.

## Talk to Caw

The home page has a chat with the main agent, and each agent has its own chat. Every message gets a reply.

- **Each agent's chat is one conversation** that keeps its context between messages. Use **New session** to start fresh, and **Stop** to stop the reply in progress.
- **To add to a reply in progress**, send another message. Claude Code reads it without starting over.
- **Pages** are Markdown documents you and the agents write together. Comment on a passage, and an agent answers.

If Claude Code loses a conversation, Caw starts a new one, gives it the recent chat history, and posts a short notice.

## What else Caw can do

Claude Code learns these features by itself, so you can ask for them in the chat. Most also have a `caw` command.

- **Reminders and recurring tasks.** Ask "every weekday at 9, summarize my open pull requests", and Caw posts the result on schedule. Use `caw schedule add`, `caw schedule list`, and `caw schedule remove` to manage schedules yourself.
- **Agents.** An agent has a name, a job and its own memory and working folder. Create one with `caw agent add <name> --purpose "<its job>"`, then point a channel at it with `caw conversation set --agent <id>`. Several channels can share one agent. A channel you never set up gets an agent of its own.
- **Memory.** Ask Caw to remember something, and it keeps one page per person, project or topic, for this agent or for all of them. Pinned pages and a list of the other page titles load whenever a conversation starts. Run `caw memory export` to save every page as Markdown.
- **Transcript.** Caw records every message to and from an agent, so it can search what was said months ago, after its chat context has dropped it.
- **Dreaming.** Once a day, each agent that had new messages reviews its transcript and tidies its memory: it merges duplicate pages, corrects facts that changed and forgets stale ones. Nothing is posted. Run `caw dream run` to do it now.
- **Web API.** The `web` plugin serves the web app and a local HTTP API with one continuous chat per agent. `caw web` prints the API's address and access token too, for a custom app.
- **Watches.** The `executor` plugin runs Executor programs on a schedule, for example to log each new email as an event that a trigger reacts to. It needs the `executor` command, so it is off until you run `caw plugin enable executor`.
- **Profiles.** A profile sets the model, the effort level, the working folder, and environment variables for Claude Code. Create one with `caw profile add`, then give it to an agent with `caw agent set --profile <name>`.

Each agent gets its own working folder in `~/.caw/agents/`, and its `CLAUDE.md` holds the agent's job. A profile can set a different folder.

## Manage the daemon

| Command                 | What it does                                                                                |
| ----------------------- | ------------------------------------------------------------------------------------------- |
| `caw status`            | Shows whether Caw is running, its live sessions, and its plugins.                           |
| `caw start`, `caw stop` | Starts or stops the daemon.                                                                 |
| `caw logs -f`           | Follows the log.                                                                            |
| `caw guide`             | Lists help topics. `caw guide <topic>` explains one.                                        |
| `caw plugin list`       | Lists plugins. Use `add`, `remove`, `enable`, `disable`, `order`, and `set` to change them. |

Caw keeps everything in `~/.caw`: the database, secrets in `.env`, the agents' folders, and the logs. To move Caw to another machine, copy that folder. To use a different folder, set `CAW_HOME`.

Caw sends no telemetry. Logs stay in `~/.caw/logs/caw.log`.

## Extend Caw

The web app, Claude Code, memory, schedules, and profiles are all plugins. You can write your own plugin to add a chat platform, an agent, a tool, or a command. Install a plugin with `caw plugin add <git-url | npm-name | path>`.

To learn how Caw works inside, read the [spec](docs/spec.md) and the [glossary](GLOSSARY.md).

## Develop Caw

To run Caw from source, clone the repository, run `bun install`, then `bun run install:global` to build `caw` and copy it into Bun's global bin folder. Run `bun run dev:setup` once per checkout. It points `CAW_HOME` at `.caw-dev/` in the checkout, so a development daemon never touches `~/.caw`. Run `bun run verify` before you open a pull request. [AGENTS.md](AGENTS.md) lists the project's conventions.

### Run the web client

The web client in `packages/web` talks to a running daemon through its web Channel. Start the daemon from this checkout with `bun packages/cli/src/main.ts start`; the `web` plugin runs by default. The daemon serves the client's build: run `bun run build:web`, then open the `app` address that `bun packages/cli/src/main.ts web` prints. To work on the client with reloads, run `bun run dev:web` and open the URL it prints. The dev server holds the Channel's token and adds it to each `/api` request, so the browser never sees it. `bun run preview:web` serves the production build the same way.

### Add a language to the web client

1. Add the code to `locales` in `packages/web/src/i18n/locales.ts`.
2. Run `bun run i18n:extract`. It creates `packages/web/src/locales/<code>/messages.po`.
3. Translate every `msgstr`.
4. Import the catalog in `packages/web/src/i18n/i18n.ts`. `typecheck` fails until you do.
5. Run `bun run verify`. `i18n:check` fails while any translation is missing.
