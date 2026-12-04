import type { GuidePage } from "@gloaming/caw-plugin-sdk/plugin";
import { maxBodyLength, memoriesPerScope } from "./memory.ts";
import { indexBudget, pinnedBudget } from "./memory-prompt.ts";

export const memoryGuide: GuidePage = {
  topic: "memory",
  summary: "Memories: durable pages you save, pin and look up across Sessions",
  body: `A Memory is a durable page about one person, project or topic: preferences,
decisions, where things live. Memories outlive Sessions. Save them with your
memory tools, not in files. Keep one Memory per person, project or topic, and
update it rather than saving a near-duplicate.

Keep a Memory short: the facts and where to look in your Transcript, not a
copy of what was said. In an agent Memory, cite the Transcript entry each fact
comes from as #<seq> right after it, e.g. \`Prefers calls after 10:00 (#412).\`
Find the entry's number with transcript_search or transcript_read, and leave a
fact uncited rather than guess a number. When a newer entry corrects a fact,
its #seq replaces the old one. Global Memories carry no #seq, because each
Agent numbers its own Transcript. memory_read shows when a Memory was last
updated; to check a detail in an agent Memory that must be current, read your
Transcript from that time with transcript_read.

Scopes:
  agent   This Agent, in every Conversation bound to it and their threads.
  global  Every Agent.

Tools:
  memory_save    Save a Memory (scope, title, body, optional pinned).
  memory_list    Ids, titles and update dates of every Memory visible here.
  memory_read    One Memory's full body and when it was last updated.
  memory_search  Find Memories by the words in their titles and bodies
                 (query, optional limit up to 20), with a snippet of each.
  memory_update  Change a title or body; use it to merge Memories.
  memory_forget  Delete a Memory.
  memory_pin     Pin or unpin a Memory.

Pinned Memories are added to the system prompt of every new Session, within a
${pinnedBudget}-character budget; Sessions already running keep their prompt. Pin only
what you need every time; each shows the day it was last updated. The titles of
the other Memories follow as a Memory index, most recently used first, within
${indexBudget} characters; open one with memory_read when it is relevant.

Caps: ${memoriesPerScope} Memories per scope, ${maxBodyLength} characters per body. A save past a cap
fails; merge related Memories with memory_update or forget stale ones, then retry.
Nothing is evicted automatically.

CLI:
  caw memory export [--out <absolute file>]
      Writes every Memory as markdown, to stdout or to the file.`,
};
