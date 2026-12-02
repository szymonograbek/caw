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

Scopes:
  agent   This Agent, in every Conversation bound to it and their threads.
  global  Every Agent.

Tools:
  memory_save    Save a Memory (scope, title, body, optional pinned).
  memory_list    Ids and titles of every Memory visible here.
  memory_read    One Memory's full body.
  memory_update  Change a title or body; use it to merge Memories.
  memory_forget  Delete a Memory.
  memory_pin     Pin or unpin a Memory.

Pinned Memories are added to the system prompt of every new Session, within a
${pinnedBudget}-character budget; Sessions already running keep their prompt. Pin only
what you need every time. The titles of the other Memories follow as a Memory
index, most recently used first, within ${indexBudget} characters; open one with
memory_read when it is relevant.

Caps: ${memoriesPerScope} Memories per scope, ${maxBodyLength} characters per body. A save past a cap
fails; merge related Memories with memory_update or forget stale ones, then retry.
Nothing is evicted automatically.

CLI:
  caw memory export [--out <absolute file>]
      Writes every Memory as markdown, to stdout or to the file.`,
};
