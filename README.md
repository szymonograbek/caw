<img src="assets/icon.svg" width="64" height="64" alt="">

# caw

Caw lets you talk to Claude Code from Discord. You send a message in a Discord channel or DM, and Claude Code works on your own computer and replies in the chat. Run it at home, then ask it to fix a build, read a file, or remind you of something while you are away from your desk.

Caw runs as a small background daemon. It keeps one Claude Code session per thread, so every conversation keeps its context between messages.

## Read this before you install

Caw gives Claude Code full access to the computer it runs on. Claude Code skips every permission prompt, and Caw has no sandbox. Anyone who can post in a channel that your bot reads can make it run commands on your machine.

Add the bot only to servers and channels where you trust every member. For the reasons behind this design, see [ADR 0001](docs/adr/0001-unsandboxed-trusted-channels.md).

## Before you start

You need:

- macOS or Linux.
- [Bun](https://bun.sh) 1.4.4 or later.
- [Claude Code](https://claude.com/claude-code), installed and signed in, with `claude` on your `PATH`.
- A Discord bot token. To get one, create an application in the [Discord Developer Portal](https://discord.com/developers/applications), add a bot, and turn on **Message Content Intent**.

## Install Caw

1. Install the `caw` command with Bun:

   ```sh
   bun add -g @gloaming/caw
   ```

2. Run the setup wizard:

   ```sh
   caw install
   ```

   The wizard asks for your Discord bot token and checks it with Discord. If the bot is in no server yet, the wizard prints an invite link. It then sets up Claude Code, lets you pick features, and asks whether Caw should start at login.

When the wizard finishes, Caw is running. Post a message in a channel that the bot can read, and Caw replies.

## Talk to Caw

Every message gets a reply. You don't need to mention the bot.

- **In a server channel**, each new message opens a thread, and that thread is its own conversation with Claude Code. Reply inside the thread to continue it.
- **In a DM**, the whole DM is one conversation. To branch off, open a thread on a message. The thread starts with a copy of the conversation so far, and the original stays as it was.
- **To add to a reply in progress**, send another message. Claude Code reads it without starting over.
- **To share a file or an image**, attach it. Caw saves it where Claude Code can open it.

Caw reacts with ❌ when a reply fails, and with ⏹️ when you stop one. Claude Code can also react with an emoji instead of writing a reply.

Two slash commands control a conversation:

| Command | What it does                               |
| ------- | ------------------------------------------ |
| `/new`  | Starts a fresh conversation in this place. |
| `/stop` | Stops the reply in progress.               |

If Claude Code loses a conversation, Caw starts a new one, gives it the recent chat history, and posts a short notice.

## What else Caw can do

Claude Code learns these features by itself, so you can ask for them in the chat. Most also have a `caw` command.

- **Reminders and recurring tasks.** Ask "every weekday at 9, summarize my open pull requests", and Caw posts the result on schedule. Use `caw schedule add`, `caw schedule list`, and `caw schedule remove` to manage schedules yourself.
- **Agents.** An agent has a name, a job and its own memory and working folder. Create one with `caw agent add <name> --purpose "<its job>"`, then point a channel at it with `caw conversation set --agent <id>`. Several channels can share one agent. A channel you never set up gets an agent of its own.
- **Memory.** Ask Caw to remember something, and it keeps one page per person, project or topic, for this agent or for all of them. Pinned pages and a list of the other page titles load whenever a conversation starts. Run `caw memory export` to save every page as Markdown.
- **Transcript.** Caw records every message to and from an agent, so it can search what was said months ago, after its chat context has dropped it.
- **Dreaming.** Once a day, each agent that had new messages reviews its transcript and tidies its memory: it merges duplicate pages, corrects facts that changed and forgets stale ones. Nothing is posted. Run `caw dream run` to do it now.
- **Web app.** The `web` plugin serves the web app and a local HTTP API with one continuous chat per agent. Run `caw web` and open its `app` address, `http://caw.localhost:2290` unless that port was taken, in a browser on the same computer. The API's address and access token are there too, for a custom app.
- **Profiles.** A profile sets the model, the effort level, the working folder, and environment variables for Claude Code. Create one with `caw profile add`, then give it to an agent with `caw agent set --profile <name>`.

Each agent gets its own working folder in `~/.caw/agents/`, and its `CLAUDE.md` holds the agent's job. Threads share their channel's folder. A profile can set a different folder.

## Manage the daemon

| Command                 | What it does                                                                                |
| ----------------------- | ------------------------------------------------------------------------------------------- |
| `caw status`            | Shows whether Caw is running, its live sessions, and its plugins.                           |
| `caw start`, `caw stop` | Starts or stops the daemon.                                                                 |
| `caw logs -f`           | Follows the log.                                                                            |
| `caw guide`             | Lists help topics. `caw guide <topic>` explains one.                                        |
| `caw plugin list`       | Lists plugins. Use `add`, `remove`, `enable`, `disable`, `order`, and `set` to change them. |

Caw keeps everything in `~/.caw`: the database, your bot token in `.env`, the conversation folders, and the logs. To move Caw to another machine, copy that folder. To use a different folder, set `CAW_HOME`.

Caw sends no telemetry. Logs stay in `~/.caw/logs/caw.log`.

## Extend Caw

Discord, Claude Code, memory, schedules, and profiles are all plugins. You can write your own plugin to add a chat platform, an agent, a tool, or a command. Install a plugin with `caw plugin add <git-url | npm-name | path>`.

To learn how Caw works inside, read the [spec](docs/spec.md) and the [glossary](GLOSSARY.md).

## Develop Caw

To run Caw from source, clone the repository, run `bun install`, then `bun run install:global` to build `caw` and copy it into Bun's global bin folder. Run `bun run dev:setup` once per checkout. It points `CAW_HOME` at `.caw-dev/` in the checkout, so a development daemon never touches `~/.caw`. Run `bun run verify` before you open a pull request. [AGENTS.md](AGENTS.md) lists the project's conventions.

### Run the web client

The web client in `packages/web` talks to a running daemon through its web Channel. Start the daemon from this checkout with `bun packages/cli/src/main.ts start` and make sure the `web` plugin runs (`bun packages/cli/src/main.ts plugin enable web`). The daemon serves the client's build: run `bun run build:web`, then open the `app` address that `bun packages/cli/src/main.ts web` prints. To work on the client with reloads, run `bun run dev:web` and open the URL it prints. The dev server holds the Channel's token and adds it to each `/api` request, so the browser never sees it. `bun run preview:web` serves the production build the same way.

### Add a language to the web client

1. Add the code to `locales` in `packages/web/src/i18n/locales.ts`.
2. Run `bun run i18n:extract`. It creates `packages/web/src/locales/<code>/messages.po`.
3. Translate every `msgstr`.
4. Import the catalog in `packages/web/src/i18n/i18n.ts`. `typecheck` fails until you do.
5. Run `bun run verify`. `i18n:check` fails while any translation is missing.
