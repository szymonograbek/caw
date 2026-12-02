# Memories are database records, not markdown files

Memories are stored as bounded rows in Caw's sqlite database (capped count and size per scope, pinned ones injected at Session open) rather than as markdown files in the Workspace. This keeps all of Caw's state in one portable place, makes the caps enforceable, and stops memory growing stale and unbounded; `caw memory export` gives a human-readable copy when needed.

## Amendment: one Memory per page

A Memory body may now hold 8000 characters instead of 1000, so one Memory is a page about one person, project or topic; the cap stays 100 Memories per scope. Anthropic's "Components of agent memory" found that one page per entity kept 57 of 57 facts against 41 of 57 for a shared table, and that agents often fail to look memory up unprompted. So besides the pinned Memories, each new Session gets a Memory index: the titles of the other Memories, most recently used first, within about 1500 characters, with a count of those left out. The agent sees what exists and opens a page with `memory_read`.
