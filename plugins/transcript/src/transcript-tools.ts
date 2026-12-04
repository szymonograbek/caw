import { Effect, Option, Schema } from "effect";
import type { Tool } from "@gloaming/caw-plugin-sdk/tool";
import { makeTool, ToolError } from "@gloaming/caw-plugin-sdk/tool";
import { toMatchExpression } from "./search-query.ts";
import type { TranscriptLine } from "./transcript-entry.ts";
import { describeStart, formatLine, Include, TranscriptStart } from "./transcript-entry.ts";
import { transcriptSqlTool } from "./transcript-sql-tool.ts";
import { TranscriptStore } from "./transcript-store.ts";

const countBetween = (max: number, fallback: number, description: string) =>
  Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: max }))
    .annotate({ description })
    .pipe(Schema.withDecodingDefaultKey(Effect.succeed(fallback)));

const includeParameter = Include.annotate({
  description:
    "said (default): what people and you said. all: also your tool calls, tool results and background tasks",
}).pipe(Schema.withDecodingDefaultKey(Effect.succeed<Include>("said")));

const lines = (found: ReadonlyArray<TranscriptLine>) => found.map(formatLine).join("\n");

/** The agent's Transcript tools, over the Transcript of the Agent the calling Conversation is bound to. */
export const transcriptTools = Effect.gen(function* () {
  const store = yield* TranscriptStore;

  const search = makeTool({
    name: "transcript_search",
    description:
      "Full-text search of everything said to and by you, in every Conversation bound to you, best match first. Search before saying you don't know or don't remember something said earlier. Each line is `#seq time(UTC) author: snippet`; read around a hit with transcript_read.",
    parameters: Schema.Struct({
      query: Schema.String.annotate({
        description: "Words to look for; entries with the exact phrase rank first",
      }),
      limit: countBetween(20, 10, "How many entries to return, 1 to 20 (default 10)"),
      include: includeParameter,
    }),
    handler: ({ query, limit, include }, context) =>
      Option.match(toMatchExpression(query), {
        onNone: () =>
          Effect.fail(new ToolError({ message: "The query has no words to search for." })),
        onSome: (match) =>
          store
            .search(context.agentId, match, limit, include)
            .pipe(
              Effect.map((found) =>
                found.length === 0 ? "Nothing in the transcript matches." : lines(found),
              ),
            ),
      }),
  });

  const read = makeTool({
    name: "transcript_read",
    description:
      "Read your transcript in order with full text, from one entry or from a moment on: what came before or after a search hit, or everything since a time.",
    parameters: Schema.Struct({
      from: TranscriptStart.annotate({
        description:
          "Where to start: an entry's #seq (a number), or an ISO 8601 time such as 2026-11-20T08:00:00Z to start at the first entry at or after it",
      }),
      count: countBetween(50, 20, "How many entries to read, 1 to 50 (default 20)"),
      include: includeParameter,
    }),
    handler: ({ from, count, include }, context) =>
      store
        .read(context.agentId, from, count, include)
        .pipe(
          Effect.map((found) =>
            found.length === 0
              ? `The transcript has no entries ${describeStart(from)}.`
              : lines(found),
          ),
        ),
  });

  const tools: ReadonlyArray<Tool> = [search, read, yield* transcriptSqlTool];

  return tools;
});
