# Chat

Each Agent has one continuous web chat. A person's message starts a Turn in the Agent's Session, and Claude's reply appears under it on the page. Follow-ups reach the same Session, so Claude remembers earlier Turns. Within a Turn the agent can use Caw's tools (memory) and run the `caw` CLI from its shell, and it learns the CLI from `caw guide`.

## Sub-features

- `chat-reply` shows Claude's reply on the page and stores both messages.
- `chat-recall` keeps context across messages.
- `chat-memory-tool` saves a Memory with `memory_save`.
- `chat-cli` runs `caw guide` from the agent's shell.

## How to get to it (user POV)

- Open the app, then `Chat with Caw` and pick an Agent, or open `/agents/<agent id>`.
- `Home` opens the main Agent's chat through `Ask Caw` while the Dashboard is empty.

## Driving it

Preconditions: baseline.

- **Reply.** Send `[caw e2e N] Reply with exactly the word: pineapple`. After the wait, the aria snapshot of `main` ends with your message and a `paragraph` `pineapple`. `V messages main 2` prints the same two lines with roles `person` and `agent`.
- **Session stored.** `sqlite3 "$CAW_HOME/caw.db" "select status, profile from sessions order by rowid desc limit 1"` prints `live|default`.
- **Recall, memory and CLI.** Send `[caw e2e N] Save a global memory titled 'favorite fruit' saying my favorite fruit is pineapple. Then run \`caw guide\` in your shell and name its topics. Also: what word did you reply with before?`. Wait up to 2 minutes. The reply confirms memory #K, lists guide topics including `web`, `pages` and `memory`, and names `pineapple`.
- **Side effect.** `V caw memory export` prints `### favorite fruit` under `## Global`.
- **Proof.** A screenshot of the chat showing your message and the reply, plus the `V messages` output.

## Gotchas

- Sonnet sometimes miscounts the guide topics in its prose. Assert the names it lists, not its count.
- A reply with Markdown renders as several paragraphs and list items; `V messages` shows it as one line with ` / ` between lines.
