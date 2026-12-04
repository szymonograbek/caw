# Scheduler

The agent, or a person with the CLI, creates a Schedule for a Conversation. When it fires, Caw delivers the prompt to that Conversation's Session as a `<task>` Turn, and the reply appears in the chat. A one-off Schedule disappears after it fires.

## Sub-features

- `schedule-agent` has the agent run `caw schedule add` for its own chat.
- `schedule-fire-once` delivers a one-off at its time and then removes it.
- `schedule-cli` covers `caw schedule add|list|remove` from a terminal.

## How to get to it (user POV)

- Ask an Agent in its chat to schedule something.
- `caw schedule add --at <ISO> --prompt <text> --conversation <id>` (or `--cron "<expr>"`) in a terminal.

## Driving it

Preconditions: baseline.

- **Ask.** In the main chat, send `[caw e2e N] Using caw, schedule a one-off task in this conversation for about 1 minute from now whose prompt is: say the single word mango. Confirm when scheduled.`
- **Stored.** `V caw schedule list --all` shows `#K  once  next <time>  conversation <id>` with the mango prompt.
- **Fires.** After `<time>`, a new reply `mango` appears in the chat with no message of yours before it. `V messages main 1` prints `agent  mango`, and `V caw schedule list --all` prints `No Schedules.`

## Gotchas

- The agent rounds the time up to the next minute, so the run can take up to 2 minutes.
- Times print in the host time zone.
