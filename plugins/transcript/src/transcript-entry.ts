import { DateTime, Schema } from "effect";

/** An entry's place in its Agent's Transcript: 1, 2, 3… with no gaps, across all its Conversations. */
export const TranscriptSeq = Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)).pipe(
  Schema.brand("TranscriptSeq"),
);

export type TranscriptSeq = typeof TranscriptSeq.Type;

/** Where reading starts: an entry's seq, or the first entry at or after a time. */
export const TranscriptStart = Schema.Union([TranscriptSeq, Schema.DateTimeUtcFromString]);

export type TranscriptStart = typeof TranscriptStart.Type;

/** `from #<seq> on` or `since <ISO time>`. */
export const describeStart = (start: TranscriptStart): string =>
  DateTime.isDateTime(start) ? `since ${DateTime.formatIso(start)}` : `from #${start} on`;

/** What was said: a person's message, the agent's reply, or a scheduled task's prompt. */
export const SaidKind = Schema.Literals(["message", "reply", "task"]);

export type SaidKind = typeof SaidKind.Type;

/** What the agent did: a tool call and its result, and a Background Turn's prompt and text. */
const WorkKind = Schema.Literals([
  "tool_call",
  "tool_result",
  "background_prompt",
  "background_text",
]);

export const EntryKind = Schema.Literals([...SaidKind.literals, ...WorkKind.literals]);

export type EntryKind = typeof EntryKind.Type;

/** Which entries transcript_search and transcript_read show: what was said, or work too. */
export const Include = Schema.Literals(["said", "all"]);

export type Include = typeof Include.Type;

/** The author recorded for the agent's replies. */
export const agentAuthor = "agent";

/** The author recorded for scheduled tasks. */
export const scheduleAuthor = "schedule";

/** The author recorded for tool results. */
export const toolAuthor = "tool";

/** The author recorded for Background Turns' prompts. */
export const backgroundAuthor = "background";

/** What a line needs to say who spoke or what ran. `tool` is set on tool entries only. */
export interface EntrySource {
  readonly kind: EntryKind;
  readonly author: string;
  readonly tool: string | null;
  readonly isError: boolean;
}

const toolOf = (source: EntrySource): string => source.tool ?? "a tool";

const labels = {
  message: (source) => source.author,
  reply: (source) => source.author,
  task: (source) => source.author,
  tool_call: (source) => `${source.author} called ${toolOf(source)}`,
  tool_result: (source) => `${toolOf(source)} ${source.isError ? "failed" : "returned"}`,
  background_prompt: () => "background task",
  background_text: () => "agent (background)",
} satisfies { readonly [K in EntryKind]: (source: EntrySource) => string };

/** Who said it, or what ran: `Ada`, `agent called Bash`, `Bash failed`, `background task`. */
export const entryLabel = (source: EntrySource): string => labels[source.kind](source);

/** One line of the Transcript, as the tools show it. `text` is the full text or a snippet. */
export interface TranscriptLine {
  readonly seq: TranscriptSeq;
  readonly label: string;
  readonly text: string;
  readonly at: DateTime.Utc;
}

/** `#<seq> <YYYY-MM-DD HH:mm> <label>: <text>`, the time in UTC. */
export const formatLine = (line: TranscriptLine): string => {
  const minute = DateTime.formatIso(line.at).slice(0, 16).replace("T", " ");

  return `#${line.seq} ${minute} ${line.label}: ${line.text}`;
};

/** How far an Agent's Transcript reaches. Seq has no gaps, so `last` is also the entry count. */
export interface TranscriptExtent {
  readonly last: TranscriptSeq;
  readonly firstAt: DateTime.Utc;
  readonly lastAt: DateTime.Utc;
}
