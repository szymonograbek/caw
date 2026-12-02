# Persistent purpose agents

## Status (2026-12-02)

All eight PRs are built on `feature/persistent-purpose-agents`, one commit each, and `bun run verify` passes. Live checks passed for PRs 2, 3, 4, 5, 7 and 8; PR 6 is covered by PR 7's live check. PR 8 was approved by the person; PRs 1, 2, 5, 6 and 7 still wait for their review. The UI plan has not started.

## What changes

Today a top-level Conversation owns the Workspace, the Harness profile and Memory, so an agent is whatever a Discord channel happens to be. This plan adds an **Agent**: a named, long-lived entity with a purpose, its own Workspace, profile and Memory. Conversations in any Channel bind to an Agent. A new web Channel gives each Agent one continuous chat for a custom UI. A transcript plugin and a dreaming plugin give Agents the two memory layers Caw lacks: a searchable log of everything said, and an offline pass that rewrites Memories from it.

Design decisions this plan takes (PR 1 records them; change them there):

- **One Agent, many Conversations.** A Discord channel and a web chat can bind to the same Agent. Each Conversation keeps its own Session, as Grok Bot keeps `MAIN`, `SLACK_DM` and `SLACK_THREAD` sessions per Bot. Memory, Workspace and transcript are shared through the Agent.
- **Existing behavior stays.** A new top-level Conversation with no binding creates its own Agent, so Discord works as it does now. Migration gives each existing top-level Conversation an Agent with the same id.
- **Purpose is the Workspace's `CLAUDE.md`.** `caw agent add --purpose` writes it; the agent edits it when told in chat. No separate prompt field, so there is one source of truth.
- **No Session rotation.** The Claude Agent SDK compacts a long Session itself (`autoCompactEnabled`, `compact_boundary` and `PreCompact` in its typings), so one resumed Session per Conversation already gives a continuous chat. `/new` resets the context and keeps Memory and transcript.
- **The Channel stays the history.** The web Channel stores its own messages, the way Discord does. The transcript plugin is a separate, Channel-independent record that belongs to the Agent; removing the web plugin must not erase an Agent's memory.
- **Global Memory stays** as the shared user facts every Agent sees. The `conversation` scope becomes `agent`.

Out of scope: the UI itself (it follows the kickoff skill's `extend.md` in its own plan, after PR 5), event triggers for Schedules, Agent-to-Agent handoff, a primary Agent.

## PRs in landing order

| PR  | Title                                              | Depends on                 | Waits for review |
| --- | -------------------------------------------------- | -------------------------- | ---------------- |
| 1   | `docs:` Agent ADR, glossary and spec               | none, branches from `main` | yes              |
| 2   | `feat(core)!:` Agents own Workspace and profile    | 1                          | yes              |
| 3   | `feat(memory)!:` Memory scoped to the Agent        | 2                          | no               |
| 4   | `feat(transcript):` searchable Agent transcript    | 2                          | no               |
| 5   | `feat(web):` web Channel with one chat per Agent   | 2                          | yes              |
| 6   | `feat(core):` background Turns                     | 2                          | yes              |
| 7   | `feat(dream):` offline Memory consolidation        | 3, 4, 6                    | yes              |
| 8   | `feat(memory)!:` Memory pages (ADR 0003 amendment) | 3, and your decision       | yes              |

```
1 → 2 → 3 → 8
    2 → 4
    2 → 6
    3, 4, 6 → 7
    2 → 5 → UI plan
```

PRs 3, 4, 5 and 6 are independent of each other once 2 lands.

Files each PR may touch:

| PR  | Files                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `docs/adr/0004-*.md`, `GLOSSARY.md`, `docs/spec.md`, this plan                                                                                                                                                                                                                                                                                                                                                                                                                |
| 2   | `packages/sdk/src/{ids,conversation,agent,interceptors,harness,events,plugin}.ts`, `packages/core/src/store/{agents,conversations,migrations}.ts`, `packages/core/src/routing/*`, `packages/core/src/sessions/{session-link-live,session-target}.ts`, `packages/core/src/home/caw-home.ts`, `packages/core/src/commands/{agent-command,conversation-command}.ts`, `packages/core/src/guide/core-guide.ts`, `plugins/claude/src/session-env.ts`, `packages/core/src/testing/*` |
| 3   | `plugins/memory/src/*`                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| 4   | `plugins/transcript/**`, `packages/sdk/src/events.ts`, `packages/core/src/routing/router.ts`, `packages/cli/src/builtins.ts`                                                                                                                                                                                                                                                                                                                                                  |
| 5   | `plugins/web/**`, `scripts/dev-setup.sh`, `packages/cli/src/builtins.ts`                                                                                                                                                                                                                                                                                                                                                                                                      |
| 6   | `packages/sdk/src/plugin.ts`, `packages/core/src/sessions/*`, `packages/core/src/store/sessions.ts`, `packages/core/src/plugins/plugin-host.ts`                                                                                                                                                                                                                                                                                                                               |
| 7   | `plugins/dream/**`, `packages/cli/src/builtins.ts`                                                                                                                                                                                                                                                                                                                                                                                                                            |
| 8   | `plugins/memory/src/*`, `docs/adr/0003-memory-in-database.md`                                                                                                                                                                                                                                                                                                                                                                                                                 |

## PR 1: Agent ADR, glossary and spec

- [ ] Depends on: nothing.
- [ ] Edits: `docs/adr/0004-agents-own-workspace-and-memory.md` (new), `GLOSSARY.md`, `docs/spec.md`.
- [ ] Builds:
  - ADR 0004 records the decisions above, including why the web Channel may create Agents although ADR 0002 makes the CLI the control surface: creating an Agent from the UI is a Channel action, the same as `/new`.
  - Glossary: adds **Agent** (avoid: bot, assistant, persona). **Transcript** and **Dream** land with PRs 4 and 7. Rewrites **Workspace**, **Harness profile** and **Memory** to say they belong to the Agent, and **Conversation** to say it binds to one Agent.
  - Spec: a new "Agents" section; the Workspace path becomes `agents/<agent-id>/`; the Memory scope list becomes `global | agent`; each later PR adds its own plugin's section.
- [ ] Result: one document set a reviewer can approve before any code.
- [ ] Verified: `bun run verify` passes (format check covers the docs); you approve the ADR.

## PR 2: Agents own Workspace and profile

- [ ] Depends on: PR 1.
- [ ] Builds:
  - SDK: `AgentId` brand; `Agent` class (`id`, `name`, `profile: Option<ProfileName>`); `Conversation` gains `agentId` and loses `profile`. `SessionOpeningContext` and `OpenSession` carry `agent` instead of `root` / `rootConversationId`. `SessionOpeningContext` keeps `root` until PR 3 moves Memory. Event `AgentCreated`. The `Caw` methods a Channel needs (`createAgent`, `bindConversation`) land in PR 5 with their first caller.
  - Core store: `agents` table. Migration, idempotent: for each top-level Conversation insert an Agent with the same id and its profile, set `agent_id` on it and its threads, then move `conversations/<id>/` to `agents/<id>/` only when the source exists and the target does not.
  - `ConversationPlaces.resolve` creates an Agent for a new unbound top-level Conversation (name from the place); threads take their parent's Agent.
  - `SessionRouting` resolves the profile from the Agent. `CawHome.workspace(agentId)`. Sessions get `CAW_AGENT_ID` in env.
  - CLI: `caw agent add <name> [--purpose <text>] [--profile <name>]`, `caw agent list`, `caw agent set [--agent <id>] [--name] [--profile]`, `caw conversation set --agent <id>`. `conversation set --profile` is removed in favor of `agent set --profile`. Guide pages updated.
- [ ] Result: Discord behaves as before; two Discord channels can share one Agent and its Workspace.
- [ ] Verified:
  - [ ] Unit: migration run twice on a seeded DB gives the same rows and directories; a new Room creates one Agent; a thread uses its parent's Agent; two bound Conversations share a Workspace path; profile change on the Agent starts a new Session on the next message (existing profile-binding test, rewritten to the Agent).
  - [ ] Live (`verify-caw`, Discord #smoke): copy a pre-PR `CAW_HOME`, start the new build, post in an existing channel. Pass: the reply comes in the same Session (no lost notice) and the agent reads a file from its old Workspace. Then `caw agent add Research --purpose "..."`, `caw conversation set --agent <id>` in a second channel, ask "what is your job?". Pass: it answers with the purpose.

## PR 3: Memory scoped to the Agent

- [ ] Depends on: PR 2.
- [ ] Builds: `MemoryScope.Conversation` becomes `MemoryScope.Agent({ agentId })`; the plugin's migration renames `conversation_id` to `agent_id` and the `scope` value `conversation` to `agent` (ids are equal after PR 2's migration). Pinned Memories come from `context.agent`. Tool descriptions, guide and `caw memory export` say "agent".
- [ ] Result: Memories saved from Discord are visible in the same Agent's web chat later.
- [ ] Verified:
  - [ ] Unit: two Conversations bound to one Agent see the same Memories; a Conversation bound to another Agent does not; caps count per Agent; migration is idempotent.
  - [ ] Live (#smoke): in channel A ask the agent to remember a fact; bind channel B to the same Agent; ask for the fact there. Pass: it answers from Memory without being told.

## PR 4: Searchable Agent transcript

- [ ] Depends on: PR 2.
- [ ] Builds:
  - Core: a `TaskDelivered { conversationId, prompt }` event from `Router.deliverTask`, so the transcript sees scheduled runs.
  - `plugins/transcript`: table `plugin_transcript_entries` (`agent_id`, `seq` per Agent, `conversation_id`, `kind: message | reply | task`, `author`, `text`, `at`) plus an FTS5 index. It appends from `MessageReceived`, `ReplySent` and `TaskDelivered`. Tools: `transcript_search(query, limit)` returning entries with seq and date, and `transcript_read(fromSeq, count)`. Guide page tells the agent to search before saying it does not remember.
- [ ] Result: an Agent can find what was said months ago in any of its Conversations, after compaction has dropped it from context.
- [ ] Verified:
  - [ ] Unit: entries from two Conversations of one Agent share one seq series; another Agent's entries never match; search ranks an exact phrase first.
  - [ ] Perf: `transcript_search` p95 over 100,000 seeded entries for one Agent, measured with a bench test. No baseline exists (new feature). Fails above 50 ms.
  - [ ] Live (#smoke): post a distinctive fact, `/new`, then ask about it. Pass: the reply quotes it and the logs show a `transcript_search` call.

## PR 5: Web Channel with one chat per Agent

- [ ] Depends on: PR 2.
- [ ] Builds: `plugins/web`, a Channel served with `Bun.serve` on `127.0.0.1`, port from settings (written by `dev:setup` per checkout), and a bearer token in `$CAW_HOME/.env` (ADR 0001: the trust boundary is who can reach the Channel).
  - Every Agent's web chat is a `Direct` place with `externalId = agentId`, so it is always `inline` and never opens threads.
  - The plugin stores its messages in `plugin_web_messages` (`agent_id`, `seq`, `role`, `text`, `at`); `history()` reads them, so lost-Session recovery works unchanged.
  - SDK: `Caw` gains `agent(id)`, `createAgent({ name, purpose })` and `bindConversation(channel, externalId, place, agentId)`.
  - HTTP: `GET /agents`, `POST /agents` (calls `createAgent` and `bindConversation`), `GET /agents/:id/messages?after=<seq>`, `POST /agents/:id/messages`, `POST /agents/:id/new`, `POST /agents/:id/stop`.
  - WebSocket `/agents/:id/stream`: new messages, typing start and stop, and tool calls from `HarnessEventReceived`.
- [ ] Result: a client can list Agents, create one with a purpose and hold one continuous chat with it.
- [ ] Verified:
  - [ ] Unit (fake Harness): a posted message produces a reply readable by `?after=`; a request without the token gets 401; `/new` closes the Session and keeps messages.
  - [ ] Live: start the daemon, `curl` `POST /agents` with a purpose, post two messages a few minutes apart with an idle close between them, then post in a bound Discord channel. Pass: the second web reply uses the first message's content (resumed Session), and the Discord reply knows a Memory saved from the web chat.

## PR 6: Background Turns

- [ ] Depends on: PR 2.
- [ ] Builds: `Caw.runBackgroundTurn(agentId, prompt): Effect<string, HarnessError>`. Core opens a fresh Session in the Agent's Workspace with its profile, Memory and tools, sends one input, collects the reply text, and closes. The Session row records an owner `Background(agentId)` instead of a Conversation, so it never becomes a Conversation's current Session and nothing is posted to a Channel.
- [ ] Result: plugins can make an Agent work without writing into any chat.
- [ ] Verified:
  - [ ] Unit: a background Turn's text is returned and no Channel `send` happens; the Agent's chat Session is untouched; a failing Harness surfaces `HarnessError`.
  - [ ] Live: a scratch plugin calling it with "list your pinned Memories" returns them in the log and nothing appears in #smoke.

## PR 7: Offline Memory consolidation (dreaming)

- [ ] Depends on: PRs 3, 4, 6.
- [ ] Builds: `plugins/dream`. Per Agent, on a configurable schedule (default nightly, skipped when the transcript has no new entries since the last Dream), it runs a background Turn with a fixed prompt: read transcript entries since the last Dream, then merge duplicate Memories, correct ones the transcript contradicts, forget stale ones and update pins within the budget. It records the last seq per Agent. Only one Dream runs per Agent at a time, so it is the only Memory writer then.
- [ ] Result: Memory stays small and correct without the chat Session spending context on it.
- [ ] Verified:
  - [ ] Unit (fake Harness): runs only when new entries exist; never two at once for one Agent; stores the last seq only after success.
  - [ ] Live: seed a Memory "favorite color is blue", say in chat "it's green now", run `caw dream run <agent>`. Pass: one Memory says green and none says blue.

## PR 8: Memory pages (ADR 0003 amendment)

- [ ] Depends on: PR 3 and your decision.
- [ ] Builds: Memory bodies grow to one page per person, project or topic (cap around 8,000 characters), with a short pinned index. Caps per Agent stay. ADR 0003 gets an amendment citing the result that one page per entity kept 57 of 57 facts against 41 of 57 for a shared table.
- [ ] Verified: unit tests for the new caps; a live check that a person's page is read when they are mentioned.

## What stays unproven

- Auto-compaction over months of one Session. The SDK has it, but no test here runs a Session past several compactions. PR 5's live check covers resume, not compaction.
- Whether agents call `transcript_search` without a prompt. The Anthropic post measured weaker models reading memory less than half the time.
- The dreaming prompt's quality. PR 7 checks one correction, not months of drift.
