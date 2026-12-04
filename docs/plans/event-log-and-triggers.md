# Event log and Triggers

Decisions are in [ADR 0007](../adr/0007-event-log-and-triggers.md). This plan is the contract the commits build to.

## Commits in landing order

| #   | Commit                                                     | Depends on |
| --- | ---------------------------------------------------------- | ---------- |
| 1   | `docs:` ADR 0007, glossary, spec, this plan                | none       |
| 2   | `feat(core):` the Event log, `publishEvent`, `caw event`   | 1          |
| 3   | `feat(core,claude):` structured answers from a small model | 1          |
| 4   | `feat(triggers):` Triggers Plugin                          | 2, 3       |
| 5   | `feat(executor):` Watches: polled Executor programs        | 2          |

## 2. The Event log

- **Types** in `packages/sdk/src/event-log.ts`:
  - `EventSource`: `core`, `custom` or a `PluginName`. `EventName`: lowercase letters, digits and `_`, starting with a letter. `EventType`: branded `<source>.<name>`, parsed by one function.
  - `EventSeq`: branded positive integer. Seqs grow but may skip numbers: a publish dropped for its key can use one up.
  - `LoggedEvent`: `Schema.Class` with `seq`, `type`, `data: Schema.Json`, `at: DateTime.Utc`.
  - `EventKind`: `{ name: EventName, summary: string, fields: ReadonlyArray<{ path: string, summary: string }> }`, what `caw event kinds` prints so an Agent knows what it can filter on.
- **Table** `events` (core migration): `seq INTEGER PRIMARY KEY AUTOINCREMENT`, `type TEXT NOT NULL`, `key TEXT` (nullable), `data_json TEXT NOT NULL`, `at` (follow how other core tables store time). Unique index on `(type, key)`; SQLite treats NULL keys as distinct. Index on `type`.
- **Publishing**:
  - `PluginContext.publishEvent(name: EventName, data: Schema.Json, options?: { key?: string })` returns `Option<LoggedEvent>`, `None` when the key was taken. The type is `<plugin name>.<name>`, so a Plugin can only publish under its own name.
  - Core publishes `core.turn_ended` `{ agentId, sessionId, conversationId: string | null, outcome, background: boolean }` when a Turn ends.
  - The insert finishes before the method returns; readers are woken after it.
- **Reading**: `Caw.eventLog` with
  - `after(seq: EventSeq | 0): Stream<LoggedEvent>`: every Event with a greater seq, in order, then each new one as it is logged. No gap and no duplicate between the replay and the live part (wake readers with a signal and re-query from the last seq, rather than streaming payloads from a PubSub).
  - `latest: Effect<EventSeq | 0>`, so a new reader can start from now.
- **Kinds**: `PluginDefinition` gains `events: ReadonlyArray<EventKind>` (pure data, like `guide`; existing Plugins declare `[]`). Core declares its own for `core.turn_ended`.
- **Retention**: Events older than 30 days are deleted at start and once a day.
- **CLI** (core command `event`):
  - `caw event kinds`: every enabled source's kinds with their fields, plus `custom.*`.
  - `caw event list [--type <type>] [--limit <n, default 20, max 100>]`: newest first, one line each with seq, type, time and the data as compact JSON.
  - `caw event emit <name> [--data <json>] [--key <key>]`: logs `custom.<name>`; prints the seq, or says the key was already logged.
- **Guide**: a core `events` page.

## 3. Structured answers from a small model

- `Harness` gains `answer(request: { profile: Profile, env, prompt: string, schema: JSON Schema object }): Effect<Schema.Json, HarnessError>`: one model call, no tools, no Session, no Memory, returning JSON valid for `schema`.
- `Caw.answer({ agentId, prompt, schema: Schema.Codec<A, I> }): Effect<A, HarnessError | AgentNotFound>` uses the Agent's profile and its Harness, builds the JSON Schema from `schema`, and decodes the result with it (a result that does not decode is a `HarnessError`).
- Claude: `query()` with `outputFormat: { type: "json_schema", schema }`, the model from a new `smallModel` setting of the claude Plugin (default `haiku`), no tools (`tools: []`), no setting sources, no saved transcript, one Turn of at most 3 model calls so an answer that misses the schema can be retried; the result is the result message's `structured_output`. The env is the daemon's and the profile's, without Plugins' Session env.

## 4. Triggers Plugin (`plugins/triggers`)

- **Tables**:
  - `plugin_triggers_triggers`: `id` (branded `TriggerId`, `trg_` plus random), `agent_id`, `conversation_id`, `event_type`, `filters_json`, `condition` (nullable), `prompt`, `max_per_hour` (default 10), `mode` (`chat | background`, default `chat`, added by migration 2), `created_at`.
  - `plugin_triggers_firings`: `trigger_id`, `event_seq`, `status` (`pending | delivered | skipped`), `reason` (nullable: why skipped, or the condition's reason), `at`; primary key `(trigger_id, event_seq)`. Removing a Trigger removes its firings.
- **Filters**: a list of `{ path, op: Equals | Contains, value }` on dotted paths into `data`. `Equals` compares the scalar's string form; `Contains` is case-insensitive substring. Every filter must hold. Pure functions in the domain, property-tested.
- **Matching** (`Triggers` service, one fiber in the Plugin's scope):
  - At start: deliver `pending` firings, then read `cursor` (`EventSeq`) from the key-value store, defaulting to `eventLog.latest` so a new install never fires on old Events.
  - For each Event from `eventLog.after(cursor)`, for each Trigger of that type, in order of creation: skip when a firing row exists or the Event was logged before the Trigger was added; else check filters; then the hourly limit (delivered firings in the last hour, from the clock); then the condition through `Caw.answer` with schema `{ matches: boolean, reason: string }`, retried 3 times with backoff. No match or over the limit: write a `skipped` row with the reason (filter misses write no row). Match: write `pending`, deliver, mark `delivered`. A condition that fails after retries is logged and written `skipped` with reason `condition check failed`. Save the cursor after each Event.
  - A chat firing's delivery is `Caw.deliverTask(conversationId, text)`, where `text` is the prompt, then `Trigger <id> fired on <type> (Event <seq>)`, the condition's reason when it has one, and the Event as `<event type="…" seq="…" at="…">` with its data as JSON. A gone Conversation removes the Trigger, as the scheduler does.
  - A background firing is only written `pending`: matching never waits on a Turn. The `BackgroundFirings` service's fiber runs pending background firings one at a time, oldest Event first, at start and each time matching writes one: `Caw.runBackgroundTurn(agentId, text)` with the chat text plus an instruction to run `caw trigger tell <trigger id>:<seq> "<message>"` only when the person needs to know. It marks the firing `delivered` when the Turn returns, or `skipped` (`background turn failed`, logged) on a `HarnessError` or timeout. The hourly limit counts pending firings too, so a queue of Turns cannot exceed it.
- **CLI** `caw trigger`:
  - `add --on <type> [--where <path>=<value> | <path>~<text>]... [--if <condition>] [--max-per-hour <n>] [--conversation <id>] [--background] <prompt>`: the Conversation defaults to the top-level Conversation of `CAW_CONVERSATION_ID`, as `caw schedule add` does, and is required in a Background Turn; the Agent is the Conversation's. Prints the id. An unknown type is allowed (Plugins may not be enabled yet) but the reply warns when no Event of that type is in the log, since a Plugin cannot read the registered kinds.
  - `list [--conversation <id>]`: id, type, filters, condition, limit, mode, last delivered time and the count fired in the last 24 hours.
  - `remove <id>`.
  - `tell <trigger id>:<seq> <message>`: from a background firing's Turn, `deliverTask` into the Trigger's Conversation, telling the chat Agent its background work on the Trigger found this and to pass it on, with the `<event>` block. Fails unless the firing exists, belongs to a background Trigger, is still `pending` and `CAW_AGENT_ID` is the Trigger's Agent.
  - `check <id> <seq>`: runs filters and the condition against a logged Event and prints the verdict and reason, delivering nothing, so an Agent can test a condition with the person before relying on it.
- **Guide** page `triggers`: what a Trigger is; to propose one and add it only once the person agreed; `caw event kinds` and `caw event list` to see what exists; `check` to test; quiet Triggers and `tell`; an example of quiet email triage.

## 5. Executor Plugin (`plugins/executor`)

Executor has no push channel for a local process (no webhook sink, its app events go only to subscribed MCP clients), so the Plugin polls.

- **`Executor` service**: runs `executor execute --file -` (command from the `command` setting, default `executor`) with a JavaScript program on stdin, parses its JSON output at the boundary, and fails with a typed `ExecutorError` (including `approval-required` or `input-required`, which a daemon cannot answer). A run is stopped after 2 minutes.
- **Watch**: a named Executor program run every `everySeconds` (default 60, at least 10). The program has its previous `state` in scope (JSON, `null` on the first run) and returns `{ events: Array<{ key, data }>, state, warnings? }`. The Plugin publishes each item as `executor.<watch name>` with its `key`, then saves `state`; warnings are logged. A failed run (an `ExecutorError`, or output of another shape) publishes nothing, keeps the state, and is logged and recorded as the Watch's last error. The name is an `EventName`.
- **Table** `plugin_executor_watches`: `name` (primary key), `program`, `every_seconds`, `state_json`, `last_run_at`, `last_error`, `created_at`.
- **Running**: one fiber in the Plugin's scope runs due Watches (never run, or `everySeconds` since the last run, failed or not), then sleeps until the next is due or Watches change. One run happens at a time, so `run` from the CLI never overlaps a scheduled run.
- **CLI** `caw executor watch`:
  - `add <name> (--template <template> [--param k=v]... | --program <file>) [--every <seconds>]`: a template's program gets its params bound into the stored program; a file is read relative to where `caw` ran. The first run starts at once.
  - `list`: each Watch with its Event type, last run, next run and last error.
  - `remove <name>`; `run <name>`: runs it now and prints the Events it published.
- **Templates** ship in the Plugin as program sources with declared params. `gmail-inbox` (param `account`): the first run finds the account's Executor id (the gmail namespace lists `acc_` ids; each profile names its address) and the mailbox `historyId`, and publishes nothing. Later runs list INBOX `messageAdded` history after `historyId`, read headers only (`format: metadata`) of at most 25 messages, and publish data `{ account, messageId, threadId, from, to, subject, snippet, date, labels }` keyed `<account>:<messageId>`. With more than 25, `historyId` stops after the last history record taken whole, so the next run continues there. A 404 starts again from the current `historyId` with a warning.
- **Kinds**: none declared, since a Watch's Event name is its own; `watch list` shows each Event type.
- **Guide** page `executor`: what a Watch is, to propose one and add it after the person agreed, the templates and their params, how to write a program against Executor tools (`executor search`, `executor describe`), and an example Trigger.

## Live check

On this checkout's daemon (`bun run dev:setup`, Discord `#smoke`):

1. `caw event emit ping --data '{"n":1}'` with a Trigger on `custom.ping` posts the task in the Conversation, and the agent answers.
2. Kill the daemon with a `pending` firing or between publish and cursor save, restart, and see the delivery happen once it is back.
3. A Trigger with `--if` skips a non-matching Event with a reason and delivers a matching one.
4. With a `gmail-inbox` Watch, a real email that arrives produces an `executor.<watch name>` Event.
