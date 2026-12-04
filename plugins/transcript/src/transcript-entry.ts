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
export const EntryKind = Schema.Literals(["message", "reply", "task"]);

export type EntryKind = typeof EntryKind.Type;

/** The author recorded for the agent's replies. */
export const agentAuthor = "agent";

/** The author recorded for scheduled tasks. */
export const scheduleAuthor = "schedule";

/** One line of the Transcript, as the tools show it. `text` is the full text or a snippet. */
export interface TranscriptLine {
  readonly seq: TranscriptSeq;
  readonly author: string;
  readonly text: string;
  readonly at: DateTime.Utc;
}

/** `#<seq> <YYYY-MM-DD HH:mm> <author>: <text>`, the time in UTC. */
export const formatLine = (line: TranscriptLine): string => {
  const minute = DateTime.formatIso(line.at).slice(0, 16).replace("T", " ");

  return `#${line.seq} ${minute} ${line.author}: ${line.text}`;
};

/** How far an Agent's Transcript reaches. Seq has no gaps, so `last` is also the entry count. */
export interface TranscriptExtent {
  readonly last: TranscriptSeq;
  readonly firstAt: DateTime.Utc;
  readonly lastAt: DateTime.Utc;
}
