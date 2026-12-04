import type { GuidePage } from "@gloaming/caw-plugin-sdk/plugin";

const overview: GuidePage = {
  topic: "overview",
  summary: "What Caw is, how you control it, and every command group",
  body: `Caw is a daemon that lets trusted people talk to agent Harnesses (Claude first)
through Channels (the web app first). Everything beyond the core is a Plugin.

You control Caw with the \`caw\` CLI, from a terminal or from the agent's shell.
Inside a Session your shell already has CAW_AGENT_ID and CAW_CONVERSATION_ID,
so commands that take --agent or --conversation default to the Agent and
Conversation you are in. A background task has no CAW_CONVERSATION_ID.

Commands:
  caw install                  First-run setup: Channel, Harness, plugins, service
  caw start | stop | status    Run the daemon in the foreground, stop it, check it
  caw logs [-f]                Print (or follow) the daemon's JSON log
  caw guide [topic]            List topics, or read one
  caw plugin ...               Install, enable, order and configure plugins
  caw agent add | list | set   Agents: their purpose, description, name and profile
  caw conversation set | show  A Conversation's Agent and Reply mode
  caw event ...                The Event log: kinds, recent Events, custom ones
  caw profile ...              Harness profiles (profiles plugin)
  caw schedule ...             Prompts delivered on a schedule (scheduler plugin)
  caw trigger ...              Work done when a matching Event is logged (triggers plugin)
  caw memory ...               Saved Memories (memory plugin)

Run \`caw guide\` for every topic, and \`caw <command> --help\` for flags.`,
};

const agent: GuidePage = {
  topic: "agent",
  summary:
    "Agents: what owns the Workspace, profile and purpose; descriptions; adding and changing them",
  body: `An Agent is a named, long-lived entity with a purpose. It owns the Workspace
(the Sessions' cwd, <home>/agents/<id>/), the Harness profile and its Memories.
Every Conversation is bound to one Agent, and several Conversations can share
one. A new channel or DM gets an Agent of its own on its first message.

The purpose is the Workspace's CLAUDE.md. Edit that file when asked to change
what the agent is for.

Every Agent should have a description: one line, at most 200 characters,
saying what it does, such as "Researches homelab hardware and writes
comparisons". People see it in the web app, and the Main Agent reads it to
decide which Agent gets a Page's work. It is not a prompt: the Harness reads
only the purpose. When your job changes, update your own description with
\`caw agent set --description "<one line>"\`.

Commands:
  caw agent add <name> [--purpose <text>] [--description <text>] [--profile <name>]
      Adds an Agent and prints its id. --purpose writes its CLAUDE.md.
  caw agent list
      Every Agent: id, name and profile, then its description and Workspace.
  caw agent set [--agent <id>] [--name <name>] [--description <text>] [--profile <name>]
      Renames the Agent, replaces its description or changes its profile. A
      Session stays bound to the profile it started with, so after a profile
      change the next message in each of its Conversations starts a new Session.
  caw conversation set --agent <id>
      Binds the current Conversation and its threads to another Agent.

--agent defaults to the Agent of CAW_CONVERSATION_ID.`,
};

const conversation: GuidePage = {
  topic: "conversation",
  summary: "Conversations, threads and Sessions; changing the Agent or Reply mode",
  body: `A Conversation is one place in a Channel where messages are exchanged, such
as an Agent's web chat, bound to one Agent. On a Channel with threads, a thread
is a child Conversation: it is bound to its top-level Conversation's Agent and
follows its Reply mode, so settings always change on the top-level one.

Reply mode:
  threaded  Each top-level message opens a thread, which is a new Session
            (default for shared rooms on a Channel with threads).
  inline    The Conversation is one Session; replies go in the main chat. A thread
            a person opens off a message Forks the main Session (always for
            direct chats, such as every web chat).

Commands:
  caw conversation show [--conversation <id>]
      The Conversation's Reply mode, Agent, profile and current Session.
  caw conversation set [--conversation <id>] [--agent <id>]
                        [--reply-mode threaded|inline]
      --agent binds the Conversation and its threads to that Agent (see
      \`caw guide agent\`) and closes their Sessions: a Session runs in its
      Agent's Workspace, so the next message starts a new one.

--conversation defaults to CAW_CONVERSATION_ID.`,
};

const plugins: GuidePage = {
  topic: "plugins",
  summary: "Installing, enabling, ordering and configuring plugins",
  body: `web, claude, memory, transcript, scheduler, triggers, executor, profiles and
dream are built-in plugins; a new home enables all of them but executor. Others
are packages with a "caw" key in their package.json.

Commands:
  caw plugin list
      Every plugin in plugin order, with its state (running, failed, disabled).
  caw plugin add <git-url | npm-name | path>
      Installs into <home>/plugins/<name>/ and enables it. Works without a daemon.
  caw plugin remove <name>          Uninstalls a plugin (built-ins can only be disabled)
  caw plugin enable | disable <name>
  caw plugin order <name> [<name> ...]
      Moves the named plugins to the front. Order decides who sees a message first.
  caw plugin set <name> <key>=<value> [...]
      Changes settings. A value that parses as JSON is JSON, e.g.
      caw plugin set web reviewDelaySeconds=30

Enabling, disabling, ordering or configuring a plugin closes live Sessions, since
their tools and system prompt are fixed while they run; each resumes on its next
message.`,
};

const install: GuidePage = {
  topic: "install",
  summary: "First-run setup with caw install, interactively or with flags",
  body: `\`caw install\` sets Caw up without a running daemon:
  1. Pick a Channel and enter its config; secrets go to <home>/.env. The web
     Channel asks nothing: once Caw runs, \`caw web\` prints the app's address.
  2. Pick a Harness and its options; they become the \`default\` profile.
  3. Pick which feature plugins to enable; all but executor are preselected.
  4. Start Caw at login (a launchd plist on macOS, a systemd user unit on
     Linux), or with --no-service only now. Caw runs when the wizard ends.

Every question has a flag, so it runs without a terminal:
  caw install --yes --channel web --harness claude --model sonnet \\
    --plugins memory,scheduler,profiles --settings-sources user,project \\
    --no-service
--yes takes the default for anything not given; a secret has no default.
Run \`caw install --help\` for every flag.`,
};

const events: GuidePage = {
  topic: "events",
  summary: "The Event log: what happened in Caw and its Plugins, and logging your own",
  body: `The Event log is Caw's durable record of things that happened, which an Agent
can react to. Each Event has a number (seq), a type written <source>.<name>,
JSON data and the time it was logged:
  core.*      Caw itself, e.g. core.turn_ended when any Agent's Turn ends
  <plugin>.*  A Plugin, under its own name, e.g. executor.inbox from an Executor Watch
  custom.*    Anything a script or you log with \`caw event emit\`
Events stay in the log for 30 days.

Commands:
  caw event kinds
      Every kind of Event the enabled sources log, with the fields of its data.
      Read it before relying on an Event type or a field.
  caw event list [--type <type>] [--limit <n>]
      Recent Events, newest first (20 by default, at most 100): seq, type, time
      and data as JSON.
  caw event emit <name> [--data <json>] [--key <key>]
      Logs custom.<name> and prints its seq. With --key, a second Event with the
      same name and key is not logged, so a script can safely run twice.

To act when an Event is logged, propose a Trigger (\`caw guide triggers\`).

Example:
  caw event emit backup_finished --data '{"host":"nas","ok":true}'`,
};

/** Core's own `caw guide` pages, listed before every Plugin's. */
export const coreGuide: ReadonlyArray<GuidePage> = [
  overview,
  install,
  agent,
  conversation,
  events,
  plugins,
];
