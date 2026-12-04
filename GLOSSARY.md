# Caw

A minimal daemon that lets people talk to agent harnesses through chat platforms, with behavior extended by plugins.

## Language

### Messaging

**Channel**:
An integration with a chat platform through which messages arrive and replies are sent (e.g. the web app).
_Avoid_: Adapter, connector, platform, transport

**Conversation**:
One addressable place inside a Channel where messages are exchanged, such as an Agent's web chat, or a room, thread or direct chat on a chat platform. Each Conversation is bound to one Agent.
_Avoid_: Chat, room, channel (when meaning the concept)

**Reply mode**:
How a Conversation maps messages to Sessions: `threaded` (each top-level message opens a new thread with its own Session) or `inline` (the Conversation is one Session; a thread a person opens forks a new Session).
_Avoid_: Session mode, thread policy

### Agents

**Agent**:
A named, long-lived entity with a purpose, which owns a Workspace, a Harness profile and its Memories; any number of Conversations can be bound to it.
_Avoid_: Bot, assistant, persona

**Description**:
One public line saying what an Agent does, shown in the web app and used by the Main Agent to route Page work; unlike the purpose, it is not a prompt.
_Avoid_: Summary, tagline, bio

**Harness**:
An agent runtime that Caw drives on the user's behalf (e.g. the Claude Agent SDK).
_Avoid_: Provider, backend, model, engine

**Session**:
One resumable Harness session, owned by a Conversation or by one Background Turn of an Agent.
_Avoid_: Thread (chat-platform meaning), run, chat

**Turn**:
One cycle of the Harness working on input until it stops and waits for more.
_Avoid_: Run, request, step

**Background Turn**:
One Turn a Plugin has an Agent take in a fresh Session of its own, with the Agent's Workspace, profile and Memory; its text goes back to the Plugin, nothing is posted to any Channel, and no Conversation's Session changes. Its prompt, text and tool use are recorded in the Transcript.
_Avoid_: Job, offline run, headless session

**Steer**:
A message delivered into a Turn already in progress, which the agent takes into account without the Turn restarting.
_Avoid_: Queue, interrupt, follow-up

**Fork**:
A new Session that starts from a copy of another Session's history; the original is unaffected.
_Avoid_: Branch, clone

**Harness profile**:
The named set of Harness settings (environment, flags, config directory) an Agent uses; each Session is permanently tied to the profile it started with.
_Avoid_: Config, account, flags

**Workspace**:
The directory an Agent's Sessions run in, holding its purpose (`CLAUDE.md`) and files.
_Avoid_: Cwd, project, folder

### Extension

**Plugin**:
A unit of behavior installed into Caw that reacts to hooks, alters what flows between Channels and Harnesses, or exposes tools to the Harness.
_Avoid_: Extension, addon, module

**Event**:
A notification of something that happened in Caw, which Plugins can observe but not change.
_Avoid_: Hook, signal, notification

**Event log**:
The durable, numbered record of Events an Agent can react to, each with a type written `<source>.<name>` and JSON data: a few of core's (`core.turn_ended`), those each Plugin publishes under its name (`executor.inbox`) and `custom.*` ones from `caw event emit`.
_Avoid_: Queue, feed, history

**Trigger**:
An Agent's standing instruction, agreed with the person, to take a Turn in a Conversation when a matching Event is logged: an Event type, optional field filters, an optional plain-language condition a small model checks, a prompt and an hourly firing limit. A quiet (background) Trigger takes a Background Turn instead and posts to the Conversation only what the Agent passes on with `caw trigger tell`.
_Avoid_: Listener, watcher, hook, rule

**Interceptor**:
A Plugin's handler at a named interception point that can change, block, or take over what is about to happen.
_Avoid_: Hook, middleware, filter

### Built-in plugins

**Memory**:
One durable page the agent keeps about a person, project or topic, for one Agent or globally; pinned Memories are always in context, the rest are listed by title and searched or read on demand. A Memory is a cache over the Transcript: it carries its last update time, and the facts in an Agent's own Memories cite the Transcript entries they come from as `#<seq>`.
_Avoid_: Note, fact, knowledge

**Transcript**:
Everything said in an Agent's Conversations (people's messages, the agent's replies and scheduled tasks) and what the agent did (its tool calls with their results, and its Background Turns' prompts and text), numbered in one series per Agent. The agent searches it and queries it with read-only SQL after compaction has dropped it from context.
_Avoid_: History, log, chat log

**Dream**:
An offline Background Turn that reads an Agent's Transcript since its last Dream and rewrites its Memories to match: merging duplicates, correcting what the Transcript contradicts, forgetting what is stale and keeping pins within budget.
_Avoid_: Consolidation job, reflection, sleep

**Watch**:
A named Executor program the `executor` plugin runs on an interval, publishing what it returns as `executor.<watch name>` Events and keeping the state it returns for its next run.
_Avoid_: Poller, monitor, feed, subscription

**Schedule**:
A recurring or one-off prompt delivered to a Conversation at a set time.
_Avoid_: Cron, job, task, reminder

### Web workspace

**Main Agent**:
The one Agent the web Channel treats as the person's main contact: its chat is on the Home page, it writes the Dashboard and it decides which Agent handles the work a Page asks for.
_Avoid_: Default agent, orchestrator, router

**Dashboard**:
The Home page the Main Agent builds in OpenUI Lang from Caw's component library.
_Avoid_: GenUI page, widget board

**Page**:
A Markdown document the person and Agents write together, stored as a file; a subpage lives in its parent's folder.
_Avoid_: Note, doc, Memory (a Memory is the agent's own)

**Page review**:
The check that runs once the person stops typing on a Page: a mentioned Agent gets the Page, otherwise the Main Agent decides whether the new text asks for work and assigns it.
_Avoid_: Trigger, watcher, auto-run

**Page's Agent**:
The **Agent** that created a **Page** or was last given work on it; it answers the **Comments** nobody else is asked about.
_Avoid_: Page owner, assignee

**Comment thread**:
A conversation the person starts on a passage of a **Page**, with replies from the person and **Agents**; it is open until someone resolves it.
_Avoid_: Annotation, note, discussion

**Comment**:
One message in a **Comment thread**, written by the person or an **Agent**.
_Avoid_: Reply (for the first one), remark

**Presence**:
Which **Agents** are on a **Page** right now: those taking a **Turn** about it, or whose tools are reading or writing it.
_Avoid_: Viewers, activity, watchers

### Control

**Guide**:
Caw's built-in manual, read via `caw guide [topic]`, from which the agent learns how to control Caw.
_Avoid_: Docs, help, caw skill
