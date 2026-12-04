# Caw — v1 spec

Terms are defined in [GLOSSARY.md](../GLOSSARY.md). Key decisions are in [docs/adr](./adr).

## Goal

A minimal daemon that lets trusted people talk to agent Harnesses (Claude Agent SDK first) through Channels (web first). Core stays small; everything else, including the web Channel and Claude, is a Plugin.

## Architecture

- **Core**: daemon lifecycle, Channel and Harness interfaces, sqlite store, routing, plugin SDK (Events + Interceptors), CLI RPC, Guide.
- **Built-in plugins**: `web`, `claude`, `memory`, `transcript`, `dream`, `scheduler`, `triggers`, `executor`, `profiles`. A home enables each one the first time it records it, except `executor`, which needs the `executor` CLI; later starts keep the person's choice. `packages/cli/src/builtins.ts` lists them with that default. On each start the daemon removes the row of a built-in that no longer ships.
- **Repo**: Bun workspaces monorepo.
  - `packages/sdk` — public plugin API (types, Event union, Interceptor types, services). The only thing plugins import.
  - `packages/core` — daemon, store, routing, RPC.
  - `packages/cli` — the `caw` binary.
  - `plugins/*` — built-in plugins.
- **Stack**: Bun, Effect v4. Distributed as an npm package (`bun add -g caw`), or compiled into a single `caw` binary (`bun run install:global`). Caw runs the Claude Code installed on the host (`claude` on `PATH`), not a bundled copy.
- **State**: everything under `~/.caw/` (DB, plugins, Workspaces, logs, `.env`), so migrating machines is a folder copy.

## Agents

An Agent is a named, long-lived entity with a purpose (ADR 0004). It owns the Workspace, the Harness profile and its Memories. Each Conversation binds to one Agent; several Conversations, in any Channels, may bind to the same one.

- A top-level Conversation nobody bound creates its own Agent, named after the place, on its first message.
- A thread binds to its parent's Agent.
- The purpose is the Workspace's `CLAUDE.md`, written by `caw agent add --purpose` and edited by the agent when asked.
- The description is one public line saying what the Agent does: trimmed, non-empty, at most 200 characters. It is optional, but every Agent should have one. The web app shows it, and the Main Agent routes Page work by it. It is not a prompt. `caw agent add --description` and `caw agent set --description` write it.
- Each Conversation keeps its own Session; the Agent's Sessions share the Workspace and Memory.
- `/new` starts a fresh Session and keeps the Agent's Workspace and Memory. Long Sessions stay continuous because the Harness compacts them.

## Conversations and Sessions

### Reply mode

Configured per Conversation:

- `threaded` (default for guild channels): each top-level message makes Caw open a thread; that thread is a new Session.
- `inline` (always for DMs): the Conversation is one Session; replies go in the main chat. A thread a person opens off a message Forks the main Session into a new one.

Every message triggers a reply; no mention is needed. `/new` resets the Conversation's Session. `/stop` interrupts the current Turn.

### Hierarchy

A thread is a child Conversation bound to its parent's Agent, so it shares the Workspace, Harness profile and Memory (required for Forks: same cwd and config dir).

### Live Sessions

- One long-lived streaming `query()` per active Session.
- Closed after 10 min idle (configurable). The next message resumes by cursor.
- Max 5 live (configurable); the least recently used one is closed first.
- A message arriving mid-Turn is a Steer: it is pushed into the live query.

### Harness profile binding

A Session is permanently bound to the Harness profile it started with. Changing an Agent's profile makes the next message in each of its Conversations start a new Session.

### Background Turns

A Plugin can have an Agent work without writing into any chat: `runBackgroundTurn(agentId, prompt)` runs one Turn in a fresh Session and returns the Turn's text.

- The Session's owner is `Background(agentId)` instead of a Conversation, so it is never a Conversation's current Session and nothing is posted to a Channel.
- It opens like any Session: the Agent's Workspace and profile, the Plugins' `SessionOpening` contributions (Memory, tools) and Caw's skills. The Caw system prompt says it is a background task whose output nobody sees.
- It runs outside the live-Session pool: open, send the prompt, collect text until the Turn ends, close. It fails after 10 min (`CAW_BACKGROUND_TURN_TIMEOUT`).
- `SessionOpened`, `BackgroundTurnStarted` (session, Agent and prompt, right before `TurnStarted`), `TurnStarted`, `HarnessEventReceived`, `TurnEnded` and `SessionClosed` (reason `finished`) are published; `ReplySent` is not. The Transcript records the Turn's prompt, text and tool use as background entries. `TurnInput` and `OutboundReply` interceptors do not run.
- Tools that act on the current Conversation fail with a tool error there.

### Lost Session recovery

The Harness's "conversation not found" error maps to a typed error. Caw then:

1. Marks the Session `lost`.
2. Starts a new Session whose first input includes a `<channel-history>` block with the last ~50 Channel messages.
3. Posts a one-line notice in the Conversation.

## Message flow

### Inbound (to the Harness)

The format follows NanoClaw:

```
<context timezone="Europe/Warsaw"/>
<message id="…" sender="Name" time="Nov 20, 2026, 9:12 AM" reply_to="…">
  <quoted_message from="X">…</quoted_message>
text
[image: foo.png — saved to <workspace>/inbox/<msgId>/foo.png]
</message>
```

- Multiple messages are newline-joined, with no outer wrapper.
- Attachments are saved to the Workspace `inbox/` and referenced by path, not sent as image blocks.
- Scheduled runs arrive as `<task current_time="…">` blocks.
- Volatile data (time, author) lives in the Turn, never in the system prompt.

### Outbound (to the Channel)

- Each finished assistant text block is posted as a message; the Channel splits it to the platform's length limit. No streaming edits.
- A typing indicator is shown while a Turn runs.
- Tool calls are hidden; a plugin can surface them.
- Reactions: ❌ (Turn failed, plus a short error reply) and ⏹️ (`/stop`) are set automatically on the triggering messages, on a Channel that keeps reactions.

## Harness interface

```
open(session: New | Resume(cursor) | Fork(cursor)) → LiveSession
LiveSession: send(message), interrupt(), close(), events: Stream<HarnessEvent>
HarnessEvent: Text | ToolCall | ToolResult | TurnEnded | Error | CursorUpdated
```

- Tools arrive Harness-agnostic (Effect Schema params plus an Effect handler). Each Harness maps them; Claude uses one in-process MCP server per plugin (`caw_<plugin>`), always loaded (never deferred).
- Each Harness decodes its opaque `resume_cursor_json` with its own Schema at the boundary.

### Claude Harness specifics

- `permissionMode: bypassPermissions` everywhere (ADR 0001).
- `settingSources` come from the profile; the default is `['user','project','local']`.
- `effort` comes from the profile; the default is `medium`.
- The system prompt is the `claude_code` preset plus a short fixed Caw append. It tells the agent:
  - it is Caw, talking through `<Channel>`;
  - to write the Channel's markup (Markdown on the web Channel);
  - to run `caw guide` to learn its controls.

  `snapshot` stays at its default so the prompt is stable for the Session's lifetime.
- `env` is `process.env` plus the profile env plus `CAW_AGENT_ID`, `CAW_SESSION_ID` and, except in a Background Turn, `CAW_CONVERSATION_ID`.
- Caw's core skill and plugin skill directories are passed as a local Claude plugin.

## Prompt caching rules

- The system prompt and tool set are fixed for a live Session's lifetime.
- Plugin contributions to the prompt or tools are collected once, at `SessionOpening`.
- Plugin toggles and setting changes:
  - Hook-only changes apply immediately.
  - Tool and prompt changes close live Sessions; they resume on their next message, costing one cache miss each.
- Nothing volatile goes in the system prompt.

## Plugin system

- A plugin is a default-exported Effect `Layer`. Its scope is the plugin's lifetime: disabling it closes the scope, which cancels subscriptions and runs finalizers.
- **Events** (observe only):
  - Core publishes every event (daemon, Channel messages, Conversation, Session, Turn, all Harness events, replies) as a tagged `CawEvent` union on a `PubSub`.
  - Plugins consume them as a `Stream`.
  - Each subscriber has its own queue, so slow plugins never block core.
- **Interceptors** (change the flow): an ordered chain per interception point. Core folds through the chain and stops at the first `drop`, `handled`, or `block`.

  | Point | Results |
  |---|---|
  | `InboundMessage` | `continue \| transform \| drop \| handled` |
  | `SessionOpening` | adds system prompt, tools, env |
  | `TurnInput` | transform what is sent to the Harness |
  | `ToolCall` | `allow \| block \| mutate` (Claude: mapped from PreToolUse) |
  | `OutboundReply` | `continue \| transform \| drop` |

- **Services from Context**:
  - registration of `tool`, `channel`, `harness`, `cliCommand`, `guidePage`, and `skillDir`;
  - `send(conversation, message)`;
  - `runBackgroundTurn(agentId, prompt)` (see Background Turns);
  - `agents`, `agent(id)`, `createAgent({ name, purpose, description })` (as `caw agent add`), `purpose(agentId)` and `setPurpose(agentId, text)` (read and replace the Workspace's `CLAUDE.md`; `None` when it has none) and `bindConversation(channel, externalId, agentId)` (finds or creates the inline Conversation at a place and binds it, as `caw conversation set --agent`), so a Channel can create Agents;
  - `store`;
  - `dataDir`, the absolute directory for the plugin's own files, `~/.caw/data/<plugin name>/` (the plugin creates it);
  - an inter-plugin event bus.
- **No guard rails** beyond typing; plugins may break things.
- **Order**: install order by default, changed with `caw plugin order`.
- **Package**: a default export plus a `caw` key in `package.json` (name, version, settings schema).
- **Install**: `caw plugin add <git-url | npm-name | path>` installs into `~/.caw/plugins/<name>/` and runs `bun install`. Built-ins ship inside Caw and are enabled by default.
- **Storage**: plugins can own tables `plugin_<name>_*` in the core DB, with migrations core runs, or use a key-value `store.get/set`.

## Persistence

- sqlite at `~/.caw/caw.db`.
- Pragmas: `journal_mode=WAL`, `busy_timeout=5000`, `foreign_keys=ON`, `synchronous=NORMAL`.
- Effect `Migrator` with numbered, idempotent migration modules. Branded ids.

| Table | Contents |
|---|---|
| `agents` | id, name, description (nullable), profile |
| `conversations` | id, channel, external_id, parent_id, agent_id, reply_mode, settings |
| `sessions` | id, conversation_id or agent_id (the owner: exactly one is set; agent_id for a Background Turn), harness, profile, status (`live \| idle \| lost \| closed`), resume_cursor_json, runtime_payload_json, forked_from_session_id, last_seen_at |
| `message_map` | channel_message_id → conversation_id, session_id |
| `plugins` | name, source, version, enabled, order, settings_json |
| `plugin_kv` | plugin, key, value_json |

Core keeps no projection or message table: the Channel is the history. The `events` table is the Event log (below), not a record of what was said. The `transcript` plugin keeps a searchable copy of what was said and done, per Agent. Its `transcript_sql` tool opens a second, read-only connection in a child process (ADR 0008).

## Event log and Triggers (ADR 0007)

- The Event log is the core table `events`: `seq`, `type` (`<source>.<name>`), `key` (nullable, unique per type), `data_json`, `at`. Events older than 30 days are deleted at start and daily.
- Core logs `core.turn_ended` `{ agentId, sessionId, conversationId, outcome, background }`. A Plugin publishes with `publishEvent(name, data, { key })`, always under its own name; an Event whose type and key are already logged is dropped. `caw event emit <name>` logs `custom.<name>`.
- Readers follow the log from a cursor with `eventLog.after(seq)`, which replays and then follows it with no gap.
- Each Plugin declares the kinds it publishes, with their fields, in its definition; `caw event kinds` lists them and `caw event list` shows recent Events.
- The Harness's `answer` makes one tool-less model call that returns JSON for a schema; Plugins reach it as `Caw.answer`, run on the Agent's profile. Claude uses the claude Plugin's `smallModel` setting (default `haiku`).
- Triggers are the `triggers` Plugin; the `executor` Plugin publishes Events from Watches (below). Both are specified in `docs/plans/event-log-and-triggers.md`.

## Control surface (ADR 0002)

- The `caw` CLI is the only control surface. It talks to the daemon over RPC on `~/.caw/caw.sock`.
- `start`, `install`, `guide`, and `plugin add` work without a running daemon.
- The agent uses the same CLI through its shell. A tiny core skill tells it to run `caw guide`. `caw guide` lists topics; `caw guide <topic>` explains one. Plugins add pages.
- The current Conversation is resolved from `CAW_CONVERSATION_ID`.
- Commands:
  - `start | stop | status | install`
  - `install` is the first-run setup wizard. Each step lists what installed plugins offer, never a hardcoded menu:
    1. Pick a Channel (web today) and enter its config. Secrets a Channel checks are saved to `~/.caw/.env`. The web Channel asks nothing; the wizard's next steps name `caw web`, which prints the app's address.
    2. Pick a Harness (Claude today) and its options. These become the `default` Harness profile.
    3. Pick which feature plugins to enable. The built-ins enabled by default are preselected and taken under `--yes`.
    4. Ask whether to start Caw at login (default yes). Yes writes and loads a launchd plist (macOS first) or a systemd user unit; no starts the daemon in the background now and removes this Caw home's service if one exists. Each Caw home has its own service: the default `~/.caw` is labeled `caw`, any other home `caw-<first 8 hex characters of the SHA-256 of its path>`, so installing one home never touches another's. Either way Caw is running when the wizard ends, restarted if it already ran.

    Every prompt has a flag, so `install` also runs non-interactively. Plugins take part through an optional `setup` in their definition.
  - `logs [-f]`
  - `guide [topic]`
  - `plugin add | remove | enable | disable | order | list | set`
  - `profile add | list | remove`
  - `agent add <name> [--purpose] [--description] [--profile] | list | set [--agent <id>] [--name] [--description] [--profile]`. `list` prints each Agent's id, name and profile, then its description and Workspace.
  - `conversation set | show`
  - `schedule add | list | remove`
  - `event kinds | list | emit`
  - `trigger add | list | remove | check`
  - `memory export`
  - `dream run | status`
- Logs are structured JSON in `~/.caw/logs/caw.log`. No telemetry.

## Built-in plugins

### claude

The Claude Agent SDK Harness (see above).

### profiles

- `caw profile add <name> --harness claude --env K=V … [--model] [--effort] [--cwd] [--settings-sources]`.
- `caw agent set [--agent <id>] --profile <name>`.
- A `default` profile applies when none is set.
- The profile's cwd overrides the Workspace default.

### memory (ADR 0003)

- Rows: scope (`global | agent`), title, body, pinned, created_at, updated_at (the last save or `memory_update`), last_used_at (the last save, update or read).
- Tools: `memory_save`, `memory_update`, `memory_forget`, `memory_list` (titles and update days), `memory_read`, `memory_search`, `memory_pin`.
- One Memory is a page about one person, project or topic; the agent updates it rather than saving a near-duplicate.
- Memories are a cache over the Transcript. By convention, taught in the `memory_save` and `memory_update` descriptions, the Guide page and the Dream prompt, each fact in an agent Memory cites the Transcript entry it comes from as `#<seq>` right after it. The agent finds the number with `transcript_search` or `transcript_read` and leaves a fact uncited rather than guessing one. Global Memories carry no `#<seq>`, because each Agent numbers its own Transcript. A Memory stays short, pointing into the Transcript rather than copying it. There is no sources column.
- `memory_read` ends with the Memory's update time and says Memories can be out of date. For an agent Memory it also tells the agent to check what was said since with `transcript_read` from that time when a detail must be current.
- `memory_search(query, limit ≤ 20, default 5)` searches the titles and bodies of the Memories the Agent can see, in memory, case-insensitively. Words are runs of letters, marks and digits; the query's one-character words are dropped, and a query with no other word is refused. A Memory matches when one of its words starts with a query word, so `deploy` finds `deployment` but `art` does not find `start`. Memories with all the query's words in a row (whatever separates them) rank first, then by how many query words they contain, how many of those are in the title, and the most recent update. Each hit shows its heading, update day and a ~200-char snippet of the body around the first match. Searching does not mark Memories used.
- Every tool and prompt names a Memory `#<id> (<scope>[, pinned]) <title>`. Where the agent may rely on a Memory without opening it (pinned Memories, `memory_list`, `memory_search`) the heading adds ` · updated YYYY-MM-DD`.
- Pinned Memories are injected at `SessionOpening` within a ~2000-char budget.
- The memory tools' texts refer to `transcript_search` and `transcript_read`, so they assume the `transcript` plugin is enabled; both plugins are built in.
- A Memory index follows them: the titles of the Agent's and global unpinned Memories, most recently used first, within a ~1500-char budget, plus how many were left out.
- Hard caps: 100 per scope, 8000 chars each. A save over a cap is rejected and the agent is told to merge or forget. No auto-eviction.
- `caw memory export` writes markdown.

### transcript

- The Transcript is everything said in an Agent's Conversations and, with `recordWork` (default true), what the agent did. Said: people's messages (`MessageReceived`), the agent's replies (`ReplySent`) and scheduled tasks (`TaskDelivered`, published by core when it delivers one). Done: each tool call and its result (`HarnessEventReceived`), a Background Turn's prompt (`BackgroundTurnStarted`) and its text blocks.
- Rows in `plugin_transcript_entries`: agent_id, seq, conversation_id (none for a Background Turn's entries), session_id (set on work entries), kind (`message | reply | task | tool_call | tool_result | background_prompt | background_text`), author (the person's name, `agent`, `schedule`, `tool` or `background`), text, tool and call_id (on tool entries only; a result copies its call's tool), is_error (on results), at. Seq runs 1, 2, 3… per Agent with no gaps, across all its Conversations and work. Migration 2 rebuilt the table keeping each row's rowid and seq, so old `#<seq>` citations stay valid.
- A tool call's text is its input as compact JSON, cut to 2,000 characters; a result keeps its first 3,000 and last 1,000 characters; a background prompt or text block keeps 8,000. A cut text says `[… N chars cut …]` where it was cut.
- Not recorded: text in a Conversation's Session (`ReplySent` already records what people saw), calls and results of the Transcript's own tools, a result whose call was not recorded, and work in a Session that opened before the plugin started. The recorder learns each Session's Agent from `SessionOpened` and forgets it at `SessionClosed` or `SessionLost`.
- An FTS5 index over the text, kept in sync by a trigger.
- Tools: `transcript_search(query, limit ≤ 20, include)`, best bm25 match first, an exact phrase above scattered words; `transcript_read(from, count ≤ 50, include)`, full text in order, where `from` is a seq or an ISO 8601 time (the first entry at or after it). `include` is `said` (default: messages, replies, tasks) or `all`. Work lines read `agent called Bash: {…}`, `Bash returned: …`, `Bash failed: …`, `background task: …` and `agent (background): …`. Both see only the calling Agent's entries.
- The query is reduced to its words, so FTS syntax is searched as text and never fails to parse.
- `transcript_sql(query)` runs one read-only SQLite SELECT over two temp views holding only the calling Agent's entries: `entries` (seq, time, at, kind, author, text, tool, call_id, is_error, session_id, conversation_id) and `entries_fts` (the same plus `fts` for `MATCH` and `rank`). An authorizer refuses every other table, the FTS index outside `entries_fts`, functions that load code or touch files, and any statement but SELECT; `excerpt(text, term)` is added. `rank` is bm25 over the whole index, so other Agents' entries shift it: the views keep answers correct, they are not a boundary between Agents. It answers with a columns line, one JSON array per row and a footer, at most 200 rows and 24,000 characters, each value cut at 1,000. Each query is a child process killed after 10 s, at most 2 at once; the process runs the statement in a Worker and exits on its own 1 s later, or as soon as the daemon that started it is gone (ADR 0008).
- At `SessionOpening`, when the Agent's Transcript has entries, a `<transcript>` section says how many it holds (`#1` to the last seq), the UTC days of the first and last entries (read through the `(agent_id, seq)` primary key), what it covers, and tells the agent to `transcript_search` before saying it does not know or remember something said earlier and to use `transcript_sql` for what it did, when, or how often. Nothing is added while the Transcript is empty.

### dream

- A Dream is a Background Turn that tidies one Agent's Memories from its Transcript, so the chat Session spends no context on it.
- Its fixed prompt tells the agent to read the Transcript since its last Dream began (`transcript_read` with that time, or from seq 1 before the first), compare it with its Memories, then merge duplicates, correct what the Transcript contradicts (replacing the fact's `#<seq>` citation with the newer entry's), forget what is stale, keep one Memory per person, project or topic, cite the entry behind each fact it saves or rewrites in an agent Memory as `#<seq>` (none in global Memories), keep Memories short pointers into the Transcript, pin only what every Conversation needs within the pin budget, and end with a short summary of the changes. One sentence points it at `transcript_sql` for counts and for what it did with its tools.
- Activity is a `MessageReceived`, `ReplySent` or `TaskDelivered` in one of the Agent's Conversations. The plugin's key-value store keeps each Agent's latest activity and the time its last successful Dream began; a Dream's own Turn posts nothing, so it is never activity.
- Every hour the plugin runs a Dream, one Agent after another, for each Agent with activity after its last Dream began (or any activity before its first) whose last Dream began at least `everyHours` ago (default 24). `enabled=false` stops this; `caw dream run` still works.
- At most one Dream runs per Agent: a manual run during one fails with "already dreaming" and the schedule skips the Agent.
- The time is stored only after the Dream succeeds, and it is the time the Dream began, so what is said during a Dream makes the next one due.
- `caw dream run [--agent <id>]` (default: the Agent of `CAW_CONVERSATION_ID`) runs one now and prints its summary. `caw dream status` lists each Agent's last Dream and last activity.

### scheduler

- A Schedule is a cron expression or a one-off time, plus a target Conversation and a prompt. It is created via `caw schedule add` (by the user or the agent).
- When it fires, it is delivered as a `<task>` message following the Conversation's Reply mode: a new thread when `threaded`, the main Session when `inline`.
- Missed runs: at most one catch-up per Schedule, and only if the missed run was due within the last 24h.

### triggers

- A Trigger is `plugin_triggers_triggers`: an id (`trg_` and 10 random characters), the Agent and Conversation, an Event type, field filters (`<path>=<value>` exact, `<path>~<text>` case-insensitive contains, on dotted paths into the data), an optional condition, a prompt, a firing limit per hour (default 10) and a mode, `chat` (default) or `background` (`--background`). `caw trigger add` creates it; the Agent proposes it and adds it only once the person agreed (the `triggers` Guide page and the command's help say so). The Conversation defaults to the top-level Conversation of `CAW_CONVERSATION_ID`, and the Agent is that Conversation's.
- One fiber follows the Event log from a cursor in the Plugin's key-value store, saved after each Event; a new install starts at the newest Event. A Trigger reacts only to Events of its type logged after it was added, in order of creation: filters first (a miss writes nothing), then the hourly limit (pending and delivered firings in the last hour), then the condition through `Caw.answer` (`{ matches, reason }`, 60 s per attempt, retried 3 times with backoff).
- Each reaction is a row of `plugin_triggers_firings`, unique per Trigger and Event: `skipped` with its reason (over the limit, the condition's reason, or `condition check failed`), or `pending` written before delivery and `delivered` after. Pending firings are delivered again at start, and an Event read again finds its row, so a crash can repeat a delivery but never lose one or fire twice on a re-read.
- A chat firing's delivery is `deliverTask` with the prompt, `Trigger <id> fired on <type> (Event <seq>)`, the condition's reason and the Event as an `<event type seq at>` block holding its data as JSON. A gone Conversation removes the Trigger.
- A background firing is a quiet one: the matching fiber writes it `pending` and moves on, and a second fiber runs pending background firings one at a time, oldest Event first, at start and whenever one is written. Each runs `runBackgroundTurn(agentId, prompt)`, where the prompt is the chat task's text followed by a paragraph saying that this is quiet work nobody sees, to run `caw trigger tell <trigger id>:<seq> "<message>"` when the person needs to know, and otherwise to finish without it. The firing is `delivered` when the Turn returns and `skipped` with reason `background turn failed` (logged) when it fails or times out; a firing still `pending` at start runs again. The Turn's text is dropped.
- `caw trigger tell <trigger id>:<seq> "<message>"` delivers, with `deliverTask` into the Trigger's Conversation, a task saying that the background work on Trigger `<id>` found something the person should know, to pass on, with the message and the `<event>` block. It fails when the firing does not exist, is a chat firing, is no longer `pending`, or `CAW_AGENT_ID` is not the Trigger's Agent. It may run more than once per firing.
- `caw trigger check <id> <seq>` judges a logged Event against the filters and condition and records and delivers nothing; `list` shows each Trigger with its mode, its last delivery and the count fired in the last 24 hours.

### executor

- A Watch is a named program in Executor (the person's app host, reached with the `executor` CLI) that the plugin runs every `--every` seconds (default 60, at least 10). Executor has no push channel for a local process, so Watches poll.
- The program has its previous `state` in scope (`null` at first) and returns `{ events: [{ key, data }], state, warnings? }`. Each event is published as `executor.<watch name>` with its key, so a repeated run never logs it twice; the state is saved only after publishing. A failed run publishes nothing and keeps the state; `watch list` shows the error.
- Runs go through `executor execute`; a tool call that waits for approval or input fails the run, since the daemon cannot answer it. The `command` setting names the CLI (default `executor`).
- Templates ship with the plugin. `gmail-inbox --param account=<address>` publishes each new INBOX email's headers (`account`, `messageId`, `threadId`, `from`, `to`, `subject`, `snippet`, `date`, `labels`), at most 25 a run, keyed `<account>:<messageId>`; its first run only records where the mailbox is.
- `caw executor watch add <name> (--template <t> [--param k=v]... | --program <file>) [--every <s>]`, `list`, `remove <name>`, `run <name>` (runs now and prints the Events). Changes take effect without a restart. Watches live in `plugin_executor_watches`.

### web

- A Channel for a custom UI: a JSON API served on `127.0.0.1`, every route under `/api`. The plugin's `port` setting, when set, is the port, used exactly (`0` picks a free one at each start), and the plugin fails when it is taken. Unset, the port is `CAW_WEB_PORT`, default `2290` ("caw" on a phone keypad), so the app's address stays the same across restarts; when that port is taken, the server takes a free one and logs a warning with its URL, so a second daemon still starts. `dev:setup` writes `CAW_WEB_PORT=0`, so dev checkouts never take the default port.
- Serves the web client (`packages/web`) for every GET outside `/api`, from its build: `packages/web/dist` (`bun run build:web`) from source, `web-client/` inside the compiled binary and beside the npm package's `caw.js`. A file in the build answers with its content type, `assets/*` (named by content hash) cached as `immutable` and the rest `no-cache`; any other path answers `index.html`, so client routes survive a reload. A missing `assets/` file is 404, and an `/api` path no route matches is a JSON 404. Without a build, those GETs answer 404 with a line saying to run `bun run build:web`; the API keeps working. `caw web` prints `app http://caw.localhost:<port>`, the address to open.
- Each Agent has one web chat: a `Direct` place with `externalId = agentId`, so it is always `inline` and never opens threads.
- Auth: every request must name the server as `caw.localhost`, `localhost` or `127.0.0.1` in its `Host` header (any port, any case), or it gets 403; this blocks DNS rebinding. An `/api` request also needs the bearer token, generated on first start and kept in the plugin's key-value store, or `Sec-Fetch-Site: same-origin`, which browsers send from a page the server served and a page's scripts cannot set. Otherwise it gets 401. `caw web` prints the app's address, the URL and the token.
- Messages live in `plugin_web_messages` (`agent_id`, `seq` per Agent, `role` `person | agent`, `text`, `at`, `channel_message_id`); `history()` reads them, so lost-Session recovery works.
- Markup is Markdown. Reactions are not kept.

  | Route | Does |
  |---|---|
  | `GET /api/agents` | `[{ id, name, description }]`; `description` is `null` when the Agent has none |
  | `POST /api/agents {name, purpose?, description?}` | `createAgent`, then binds its web chat; answers `{ id, name, description }` |
  | `GET /api/agents/:id/messages?after=<seq>&limit=<n>` | stored messages, oldest first |
  | `POST /api/agents/:id/messages {text}` | stores the person's message (author from the `person` setting, default `you`) and delivers it |
  | `POST /api/agents/:id/new`, `/stop` | `/new`, `/stop`; answers `{ text }` |
  | `GET /api/agents/:id/stream` | Server-Sent Events: `Message`, `Typing`, `ToolCall` |
  | `GET /api/main` | the Main Agent as `{ id, name, description }`, created on first use with a description |
  | `GET /api/dashboard` | the Dashboard: `Empty`, `Ready { dashboard, problems }` or `Invalid { problems }` |
  | `GET /api/pages` | `[{ id, title, parentId, work }]`, parents before their subpages |
  | `POST /api/pages {title, parentId, content?, draft?}` | adds a Page; answers it with its content (201). `content` is `{base, text}`: `text` is its first Markdown, titled by its first `# ` heading, or by `title` written as that heading when it has none. `draft` is the web app's key for the draft: a request for a draft that already became a Page saves `text` on it as an edit from `base` instead, so one draft makes one Page however many requests arrive, in any order |
  | `GET /api/drafts/:key` | the Page the draft `key` became; 404 when none exists |
  | `GET /api/pages/:id` | one Page with its content, `work` and `present` (the Agents on it, in arrival order); 404 when unknown |
  | `PUT /api/pages/:id {base, text}` | saves the person's edit on top of the newest file and restarts the Page's review timer; answers the merged Page |
  | `GET /api/pages/:id/comments` | the Page's comment threads, open and resolved, oldest first; 404 when the Page is unknown |
  | `POST /api/pages/:id/comments {anchor, text}` | the person opens a thread; answers it (201) and an Agent answers in the background |
  | `POST /api/comments/:threadId/replies {text}` | the person replies, which reopens a resolved thread; 404 when unknown |
  | `POST /api/comments/:threadId/resolve`, `/reopen` | sets the thread's status; idempotent |
  | `GET /api/workspace/stream` | Server-Sent Events: `ChangedPages`, `ChangedPage`, `ChangedWork`, `ChangedComments`, `ChangedPresence`, `ChangedDashboard`, `ChangedAgents` |

- **Workspace** (ADR 0005, `docs/plans/web-workspace.md`). The plugin's files live in its `dataDir`.
  - The **Main Agent** is an ordinary Agent named "Caw", created the first time it is needed; its id is in the plugin's key-value store, and it is created again when that Agent no longer exists. Its web chat is the Home page's chat. Its role (the Dashboard, Page review, comments, routing by description) is not in its `CLAUDE.md`: the web plugin adds it to the system prompt of every Session the Main Agent opens, so each Caw version's instructions apply at once. Its purpose is a short line written at creation, the person's and the Agent's to edit. When the plugin starts and the Main Agent's purpose is exactly one Caw used to write with the role in it, the plugin replaces it with the short one; an edited purpose stays.
  - The **Dashboard** is `dashboard.oui`, written by the Main Agent in OpenUI Lang against Caw's component library (`Dashboard`, `Section`, `Row`, `Metric`, `Text`, `List`, `Progress`, `PageLink`). The server parses it with `@openuidev/lang-core` and answers a typed tree; a block that does not decode is dropped and named in `problems`. `caw guide dashboard` prints the library's prompt; `caw dashboard path | check`.
  - **Pages** are Markdown files under `pages/`: `<id>.md`, a subpage in the folder named after its parent's id. The id is the title's slug, unique across all Pages (`-2`, `-3` when taken), or `page` for a title with no letters or digits. `new` is never an id, because `/pages/new` is the web app's address for a Page not created yet: a Page titled New gets `new-2`, and a file named `new.md` is not a Page. The title is the first `# ` heading. Writes go to a temporary file and are renamed into place. A save carries `base`, the content the person edited; the person's edit is the one splice from `base` to `text`, placed in the newest file by its surrounding text, or appended at the end when no single place fits. Changes on disk, by anyone, reach `/workspace/stream`.
  - **Creating Pages**: `caw page add "<title>" [--parent <page-id>]` prints the new Page's id and file. The Main Agent's role instructions, the `pages` Guide page and the Page work prompt tell Agents to keep results the person comes back to (tracked offers, a comparison, a log) on a Page, under the Page they work on, and to pair recurring tracking with a Schedule that updates it. In the web app, New page and Add subpage open a draft at `/pages/new` (`?parent=<page-id>` for a subpage) that exists only in the browser, with the caret in its empty title. On arrival the app makes up the draft's key (16 lowercase letters and digits, from Effect's `Random`) and replaces the address with one that holds it (`?draft=<key>`). The draft becomes a Page when the person commits its title (Enter, moving into the body, or the title losing focus with text in it) or leaves it with something written, in the app or by closing or reloading the tab: the client sends `POST /api/pages` with the draft's content and key, and replaces the address with the Page's. A tab that closes sends it with `keepalive` from `pagehide`, and a draft whose create is still on its way is sent again with what was typed since, against what that create carried. The plugin's key-value store keeps each draft key's Page id (`page-draft:<key>`), so a draft makes one Page however many of its requests arrive, also across a restart. A draft address opened again (a reload, history, a reopened tab) asks `GET /api/drafts/:key` before showing the draft, and replaces the address with the Page the draft became; the server answers that after any create of the draft it has started. A draft left with only a body is created as "Untitled". An empty draft is never sent. Each Page has an Agent (`page-agent:<id>` in the plugin's key-value store): the Agent that created it inside a Session (`CAW_AGENT_ID`, which the CLI sends with every command), or the last one given work on it.
  - **Page review**: each `PUT` restarts the Page's timer (`reviewDelaySeconds`, default 20); Agent edits never start one. The server keeps the person's saves since the last review in memory, so a restart forgets the unreviewed ones. When the timer fires, the review takes them and replays each save's splice on the Page as it was before the first one; the new text is the lines that changed, so no Agent's writing in between, by Page work, a chat or a Schedule, is ever in it. New `@handle` mentions (an Agent's name in lowercase, words joined by `-`) hand the Page to those Agents. Otherwise the Main Agent reads the new text in a Background Turn (work `Reading`) and assigns it with `caw page assign <page-id> --agent <id> [--brief <text>]` to the Agent whose description fits, creating an Agent with `--description` first when none fits. Its prompt lists each Agent's id, name, handle and description. The assigned Agent works in a Background Turn (work `Working`); one Agent works on a Page at a time. Saves made while the Page is busy wait for the next review; a review that came due meanwhile runs when the work ends, and failed work hands its saves back to it. `caw page list | add | path | assign | comment`.
  - **Comment threads** (ADR 0006): rows in `plugin_web_comment_threads` and `plugin_web_comments`. A thread is anchored by `quote`, the selected text as the editor renders it, with up to 32 characters of `prefix` and `suffix`; the client finds it again on every render and shows it detached when it cannot. When the person opens a thread or replies, one Agent answers in a Background Turn and its final reply is posted as its comment: the Agent the new comment mentions by handle, else the thread's last Agent author, else the Page's Agent, else the Main Agent. One Turn per thread at a time (`work` is `Replying`); replies sent during it are answered in one more Turn. A failed Turn posts nothing. The Main Agent can hand a thread over with `caw page comment assign <thread-id> --agent <id>`; the other Agent's answer is posted instead of its own. Agents read threads with `caw page comment list <page-id>` and ask about a passage with `caw page comment add <page-id> --quote "<text>" "<comment>"`, which starts no reply.
  - **Presence**: an Agent is on a Page while a Turn Caw started about it runs (review, work, a comment reply), and while a Turn of any of its Sessions runs once that Turn's tool calls named the Page's file or ran `caw page` with its id. Each Agent is listed once, in arrival order.

## Workspace

- Default `~/.caw/agents/<agent-id>/`: the Sessions' cwd, the Agent's CLAUDE.md (its purpose), and `inbox/`.
- Overridable by the profile's cwd.

## Security (ADR 0001)

- No sandbox, `bypassPermissions` everywhere, no allowlist.
- The trust boundary is Channel membership: only trusted people are present.
