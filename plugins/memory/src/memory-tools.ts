import { DateTime, Effect, Option, Schema } from "effect";
import type { Tool, ToolContext } from "@gloaming/caw-plugin-sdk/tool";
import { makeTool, ToolError } from "@gloaming/caw-plugin-sdk/tool";
import type { Memory, MemoryNotFound, MemoryScopeFull, MemoryTooLong } from "./memory.ts";
import {
  datedHeading,
  maxBodyLength,
  maxTitleLength,
  MemoryId,
  MemoryScope,
  memoriesPerScope,
  memoryHeading,
} from "./memory.ts";
import { MemoryStore } from "./memory-store.ts";
import { pinnedBudget, renderPinned } from "./memory-prompt.ts";
import type { MemoryHit } from "./memory-search.ts";
import { searchMemories, toSearchTerms } from "./memory-search.ts";

const ScopeParam = Schema.Literals(["global", "agent"]).annotate({
  description: "`agent` (you, in every Conversation bound to you) or `global` (every Agent)",
});

const IdParam = MemoryId.annotate({ description: "The Memory's id, as memory_list shows it" });

const toScope = (scope: typeof ScopeParam.Type, context: ToolContext): MemoryScope =>
  scope === "global"
    ? MemoryScope.cases.Global.make({})
    : MemoryScope.cases.Agent.make({ agentId: context.agentId });

const scopeName = (scope: MemoryScope): string =>
  MemoryScope.match(scope, {
    Global: () => "The global scope",
    Agent: () => "This Agent",
  });

/**
 * Where the agent learns that a Memory may be stale. Only an agent Memory
 * points at the Transcript: a global one is shared by Agents whose Transcripts
 * differ.
 */
const freshnessNote = (memory: Memory): string => {
  const updated = DateTime.formatIso(memory.updatedAt);

  return MemoryScope.match(memory.scope, {
    Global: () => `Updated ${updated}. Memories can be out of date.`,
    Agent: () =>
      `Updated ${updated}. Memories can be out of date: when a detail must be current, check what was said since with transcript_read from "${updated}".`,
  });
};

const describeHit = (hit: MemoryHit): string => `${datedHeading(hit.memory)}\n  ${hit.snippet}`;

const notFound = (error: MemoryNotFound) =>
  new ToolError({
    message: `No Memory #${error.id} is visible here. memory_list shows the ids you can use.`,
  });

const tooLong = (error: MemoryTooLong) =>
  new ToolError({
    message:
      error.field === "body"
        ? `The body is ${error.length} characters; the cap is ${maxBodyLength}. Drop what no longer holds, or split it into one Memory per topic.`
        : `The title is ${error.length} characters; the cap is ${maxTitleLength}.`,
  });

const scopeFull = (error: MemoryScopeFull) =>
  new ToolError({
    message: `${scopeName(error.scope)} already holds ${memoriesPerScope} Memories, the cap. Merge related Memories with memory_update or remove stale ones with memory_forget, then save again.`,
  });

/** The agent's Memory tools. Agent scope means the Agent the calling Conversation is bound to. */
export const memoryTools = Effect.gen(function* () {
  const store = yield* MemoryStore;

  const save = makeTool({
    name: "memory_save",
    description: `Save something worth remembering in later Sessions. Keep one Memory per person, project or topic: if one already covers it, add to it with memory_update instead of saving a near-duplicate. At most ${memoriesPerScope} Memories per scope and ${maxBodyLength} characters per body. Keep it short: the facts and where to look, pointing to the Transcript for detail rather than copying it. In an agent Memory, cite the Transcript entry each fact comes from as #<seq> right after it, e.g. \`Prefers calls after 10:00 (#412).\` Find the entry's number with transcript_search or transcript_read; leave a fact uncited rather than guess a number. Global Memories carry no #seq, because each Agent numbers its own Transcript. Pinned Memories are in every new Session's system prompt; keep pins for what you need every time.`,
    parameters: Schema.Struct({
      scope: ScopeParam,
      title: Schema.String.annotate({
        description: "A short title naming the person, project or topic",
      }),
      body: Schema.String,
      pinned: Schema.Boolean.pipe(Schema.withDecodingDefaultKey(Effect.succeed(false))),
    }),
    handler: ({ scope, ...draft }, context) =>
      store.save(toScope(scope, context), draft).pipe(
        Effect.map((memory) => `Saved ${memoryHeading(memory)}.`),
        Effect.catchTags({
          MemoryScopeFull: (error) => Effect.fail(scopeFull(error)),
          MemoryTooLong: (error) => Effect.fail(tooLong(error)),
        }),
      ),
  });

  const update = makeTool({
    name: "memory_update",
    description:
      "Change a Memory's title, body, or both. Use it to add to a Memory's page, correct it, or merge Memories. In an agent Memory, cite the Transcript entry behind each fact you add or correct as #<seq> right after it, found with transcript_search or transcript_read; leave a fact uncited rather than guess a number. When a newer entry corrects a fact, its #seq replaces the old one. Global Memories carry no #seq, because each Agent numbers its own Transcript.",
    parameters: Schema.Struct({
      id: IdParam,
      title: Schema.OptionFromOptionalKey(Schema.String),
      body: Schema.OptionFromOptionalKey(Schema.String),
    }),
    handler: ({ id, ...changes }, context) =>
      store.update(context.agentId, id, changes).pipe(
        Effect.map((memory) => `Updated ${memoryHeading(memory)}.`),
        Effect.catchTags({
          MemoryNotFound: (error) => Effect.fail(notFound(error)),
          MemoryTooLong: (error) => Effect.fail(tooLong(error)),
        }),
      ),
  });

  const forget = makeTool({
    name: "memory_forget",
    description: "Delete a Memory for good.",
    parameters: Schema.Struct({ id: IdParam }),
    handler: ({ id }, context) =>
      store.forget(context.agentId, id).pipe(
        Effect.map(() => `Forgot Memory #${id}.`),
        Effect.catchTag("MemoryNotFound", (error) => Effect.fail(notFound(error))),
      ),
  });

  const list = makeTool({
    name: "memory_list",
    description:
      "List the ids, titles and last update dates of every Memory visible here: global ones and this Agent's.",
    parameters: Schema.Struct({}),
    handler: (_, context) =>
      store
        .visible(context.agentId)
        .pipe(
          Effect.map((memories) =>
            memories.length === 0 ? "No Memories yet." : memories.map(datedHeading).join("\n"),
          ),
        ),
  });

  const read = makeTool({
    name: "memory_read",
    description: "Read a Memory's full body.",
    parameters: Schema.Struct({ id: IdParam }),
    handler: ({ id }, context) =>
      store.read(context.agentId, id).pipe(
        Effect.map(
          (memory) => `${memoryHeading(memory)}\n\n${memory.body}\n\n${freshnessNote(memory)}`,
        ),
        Effect.catchTag("MemoryNotFound", (error) => Effect.fail(notFound(error))),
      ),
  });

  const search = makeTool({
    name: "memory_search",
    description:
      "Search the titles and bodies of the Memories visible here for a word or phrase, best match first. Each hit shows the Memory's heading and a snippet; open it with memory_read.",
    parameters: Schema.Struct({
      query: Schema.String.annotate({
        description: "Words to look for; Memories with the exact phrase rank first",
      }),
      limit: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 20 }))
        .annotate({ description: "How many Memories to return, 1 to 20 (default 5)" })
        .pipe(Schema.withDecodingDefaultKey(Effect.succeed(5))),
    }),
    handler: ({ query, limit }, context) =>
      Option.match(toSearchTerms(query), {
        onNone: () =>
          Effect.fail(new ToolError({ message: "The query has no words to search for." })),
        onSome: (terms) =>
          store.visible(context.agentId).pipe(
            Effect.map((memories) => searchMemories(memories, terms, limit)),
            Effect.map((hits) =>
              hits.length === 0
                ? "No Memory matches. transcript_search looks through everything said to and by you."
                : hits.map(describeHit).join("\n"),
            ),
          ),
      }),
  });

  const pin = makeTool({
    name: "memory_pin",
    description: `Pin a Memory so every new Session starts with it in context, or unpin it. Pinned Memories share a ${pinnedBudget}-character budget. Sessions already running keep their prompt.`,
    parameters: Schema.Struct({ id: IdParam, pinned: Schema.Boolean }),
    handler: ({ id, pinned }, context) =>
      Effect.gen(function* () {
        const memory = yield* store.pin(context.agentId, id, pinned);
        const nowPinned = yield* store.pinned(context.agentId);
        const { omitted } = renderPinned(nowPinned);

        const overflow =
          omitted > 0
            ? ` ${omitted} pinned Memories no longer fit the ${pinnedBudget}-character budget; unpin or shorten some.`
            : "";

        return `${pinned ? "Pinned" : "Unpinned"} ${memoryHeading(memory)}.${overflow}`;
      }).pipe(Effect.catchTag("MemoryNotFound", (error) => Effect.fail(notFound(error)))),
  });

  const tools: ReadonlyArray<Tool> = [save, update, forget, list, read, search, pin];

  return tools;
});
