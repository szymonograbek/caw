# Agents

Besides the main Agent, the person can add Agents in the web app. Each one has its own Workspace, profile and one continuous chat, separate from every other Agent's.

## Sub-features

- `agent-create` adds an Agent from the `New agent` dialog and opens its chat.
- `agent-chat` keeps each Agent's messages in its own chat.

## How to get to it (user POV)

- `button "Chat with <Agent>"`, then `menuitem "New agent"`.
- `caw agent add` in a terminal, or `POST /api/agents`.

## Driving it

Preconditions: baseline.

- **Create.** Open the menu and pick `New agent`. In `dialog "New agent"`, fill `textbox "Name"` with `Scribe e2e N` and `textbox "Description"` with `Writes short notes`, then click `button "Create agent"`. The page moves to `/agents/<new id>` with `heading "Scribe e2e N"` and `textbox "Message Scribe e2e N"`.
- **Stored.** `V api /agents` lists the new Agent with its description, and `V caw agent list` shows it with profile `default` and its own Workspace.
- **Own chat.** In the new chat, send `[caw e2e N] Reply with exactly the word: kiwi`. The reply is `kiwi`. `V messages <new id>` shows both messages, and `V messages main` does not.
- **Switch.** Open the `Chat with` menu. It lists both Agents as `menuitemradio`; picking the main Agent returns to its chat.

## Gotchas

- An Agent cannot be deleted from the web app. Reuse one across runs, or reset the state as `../SKILL.md` describes.
