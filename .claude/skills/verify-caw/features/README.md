# Caw verification map

One recipe per user-facing feature. Read `../SKILL.md` first, then follow the file for the feature you are proving.

## Baseline

- `V launch` has returned, and `V doctor` shows every plugin running, `executor: disabled` and `default  harness=claude  model=sonnet`.
- The `caw-web` browse tab is open on the main Agent's chat (`V url main`).

## Conventions

- Keep prompts tiny and exact ("Reply with exactly ...") to limit cost and make assertions exact.
- Restore what a recipe changes (profiles, Agents' settings) at its end.
- Report an entry point you could not reach with what you tried and the unmet precondition. Never count it as verified through a different path.

## Features

| File | Feature |
| --- | --- |
| [chat.md](chat.md) | A message gets Claude's reply on the page; follow-ups keep context; memory and the `caw` CLI from the agent's shell |
| [session-control.md](session-control.md) | `New session`, `Stop`, and a profile change starting a new Session |
| [agents.md](agents.md) | `New agent` creates an Agent with its own chat |
| [pages.md](pages.md) | A new Page, the Page review that fills it, and comments an Agent answers |
| [dashboard.md](dashboard.md) | `Ask Caw` on Home builds the Dashboard |
| [scheduler.md](scheduler.md) | The agent schedules a task; it fires as a message in the chat |
| [install-wizard.md](install-wizard.md) | `caw install` from flags and interactively |
