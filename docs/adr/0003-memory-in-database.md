# Memories are database records, not markdown files

Memories are stored as bounded rows in Caw's sqlite database (capped count and size per scope, pinned ones injected at Session open) rather than as markdown files in the Workspace. This keeps all of Caw's state in one portable place, makes the caps enforceable, and stops memory growing stale and unbounded; `caw memory export` gives a human-readable copy when needed.

## Amendment: one Memory per page

A Memory body may now hold 8000 characters instead of 1000, so one Memory is a page about one person, project or topic; the cap stays 100 Memories per scope. Anthropic's "Components of agent memory" found that one page per entity kept 57 of 57 facts against 41 of 57 for a shared table, and that agents often fail to look memory up unprompted. So besides the pinned Memories, each new Session gets a Memory index: the titles of the other Memories, most recently used first, within about 1500 characters, with a count of those left out. The agent sees what exists and opens a page with `memory_read`.

## Amendment: Memories are a cache over the Transcript

A Memory written at save time is a guess about which questions will come later, and whatever it leaves out is gone from it. The Transcript keeps every entry verbatim and is searchable, so it is the record, and a Memory is a cache and an index over it. Each Memory now carries the time it was last saved or updated, and the facts in an Agent's own Memories cite the Transcript entries they come from as `#<seq>`, by convention rather than a column. Global Memories carry no citations, because each Agent numbers its own Transcript and a `#<seq>` would point at a different entry for each reader. The agent can check a fact against its source, see how old it is, and correct it when a newer entry disagrees. `memory_search` finds a Memory by what it says, and a note at Session open says how many Transcript entries exist and over which days, so the agent searches before saying it does not know.

ADR 0008 widens the Transcript to tool calls and Background Turns and adds `transcript_sql`, so a Memory can also cite what the agent did.
