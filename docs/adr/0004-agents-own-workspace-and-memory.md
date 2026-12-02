# Agents own the Workspace, Harness profile and Memory

An Agent is a named, long-lived entity with a purpose. It owns the Workspace, the Harness profile and the Agent-scoped Memories; until now the top-level Conversation owned them. Each Conversation binds to one Agent, and several Conversations, in one Channel or in different ones, can bind to the same Agent. Each Conversation keeps its own Session, so an Agent reached from Discord and from a web chat has two Sessions sharing one Workspace and one Memory. A top-level Conversation that nobody bound creates its own Agent on its first message, so a Channel used the old way keeps working the old way.

The Agent's purpose is its Workspace's `CLAUDE.md`. `caw agent add --purpose` writes it, and the agent edits it when asked in chat. There is no separate purpose field, so the Harness reads the same text the person sees.

We wanted agents with different jobs, each with one continuous chat that keeps its own memory, reachable from a custom UI as well as Discord. Tying identity to a Discord channel made that impossible: the same agent could not be reached from two places, and a UI would have to fake Discord places.

We chose not to rotate Sessions to keep a chat continuous. The Claude Agent SDK compacts a long Session itself, so one resumed Session per Conversation is already a continuous chat. `/new` starts a fresh Session and keeps the Agent's Memory and Workspace.

## Consequences

- Workspaces move from `conversations/<id>/` to `agents/<id>/`. The migration gives every existing top-level Conversation an Agent with the same id, so the move is a rename.
- The profile moves from the Conversation to the Agent: `caw agent set --profile` replaces `caw conversation set --profile`.
- The Memory scope `conversation` becomes `agent`. `global` stays and holds facts every Agent shares.
- A Channel may create Agents and bind Conversations to them through the plugin SDK. This does not contradict ADR 0002: creating an Agent from a chat UI is a Channel action, like `/new`, and the CLI still exposes every control.
