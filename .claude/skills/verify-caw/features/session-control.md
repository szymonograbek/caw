# Session control: New session, Stop, profile change

`New session` closes the chat's Session, so the next message starts fresh while the chat history stays on the page. `Stop` interrupts the running Turn. Changing an Agent's profile makes the next message in each of its chats start a new Session on that profile.

## Sub-features

- `control-new` resets the Session and shows `Started a new session.`
- `control-stop` interrupts the Turn, keeps the partial reply and shows `Stopped.`
- `control-profile` starts a new Session after `caw agent set --profile`.

## How to get to it (user POV)

- The `New session` button in the chat's header.
- The `Stop` button, which replaces `Send` while a Turn runs.
- `caw agent set --agent <id> --profile <name>` in a terminal, or asking the agent to do it.

## Driving it

Preconditions: a chat whose Session has replied at least once.

- **New session.** Click `button "New session"`. A `status` reads `Started a new session.` Then send `[caw e2e N] Without using any tools: what single word did you reply with earlier in this conversation? If you have no earlier messages, reply exactly: fresh`. The reply is `fresh`, and the earlier messages are still on the page.
- **Stop.** Send `[caw e2e N] Without tools, write the numbers from 1 to 400 as English words, one per line.`, wait 4s, then click `button "Stop"`. A `status` reads `Stopped.`, and the partial reply ends well before "four hundred". `V messages main 1` prints the same partial text.
- **Profile.** `V caw profile add other --harness claude --model haiku`, then `V caw agent set --agent <id> --profile other` (ids from `V caw agent list`). In that Agent's chat, send `[caw e2e N] Which Claude model family are you (haiku, sonnet or opus)? Reply with just that one word.` The reply is `haiku`, and `sqlite3 "$CAW_HOME/caw.db" "select status, profile from sessions order by rowid desc limit 1"` prints `live|other`.
- **Restore.** `V caw agent set --agent <id> --profile default`, then `V caw profile remove other`.

## Gotchas

- `Stop` interrupts only a running Turn. Use a pure-text task so the Turn is still running when you click.
