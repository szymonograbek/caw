# Pages are Markdown files that the Main Agent reviews

The web workspace adds Pages: Markdown documents the person and Agents write together. Pages are files under the web plugin's data directory, not database rows. ADR 0003 keeps Memories in the database because they are the agent's bounded, injected context. Pages are the person's documents: they have no cap, nothing injects them into a Session, and Agents edit them with the file tools they already have. The Edit tool refuses to write a file that changed since it was read, which already handles an Agent and the person editing one Page at once. The person's own saves carry the text they edited from, and the server applies their edit on top of the newest file.

One Agent is the Main Agent: the web plugin creates it the first time it is needed and keeps its id. Its chat is on the Home page and it owns the Dashboard. When the person stops typing on a Page, the server reviews the new text. An `@handle` naming an Agent assigns the Page to that Agent. Otherwise the Main Agent reads the new text in a Background Turn and decides whether it asks for work. If it does, the Main Agent assigns it with `caw page assign`, creating an Agent first when none fits. Routing through the CLI keeps ADR 0002: the Main Agent uses the same controls the person has.

## Consequences

- The Main Agent is a web plugin concept, not a core one. Another Channel that wants one reads it through the web plugin's Guide page.
- The Main Agent's role comes from the web plugin's code, added to the system prompt of each Session it opens, not from its `CLAUDE.md`. The role changes with Caw versions, and a `CLAUDE.md` written once at creation would keep the old one; the purpose stays the person's to edit.
- Review runs only on the person's saves, and reads only their words: the server keeps their saves since the last review and replays them on the Page as it was before the first one, so Agents' writing in between never counts as new. The saves are kept in memory; a restart loses those not reviewed yet.
- Review runs only on the person's saves. Agent edits change the file directly, so an Agent's own writing never triggers another review.
- The Dashboard is OpenUI Lang in one file the Main Agent writes. The server parses it against Caw's component library, and `caw guide dashboard` prints the prompt that library generates, so the parser and the agent's instructions come from one definition.
