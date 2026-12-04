import { DateTime } from "effect";
import type { TranscriptExtent } from "./transcript-entry.ts";

const entryCount = ({ last }: TranscriptExtent): string =>
  last === 1 ? "1 entry (#1)" : `${last} entries (#1 to #${last})`;

/**
 * The system prompt section that tells a new Session how much its Transcript
 * holds, so the agent searches it instead of giving up on what left its context.
 * `recordWork` is the setting: whether tool calls and background tasks are in it.
 */
export const transcriptNote = (extent: TranscriptExtent, recordWork: boolean): string => {
  const holds = recordWork
    ? "everything said in every Conversation bound to you, your background tasks, and the tools you called"
    : "everything said in every Conversation bound to you";

  return `<transcript>
Your Transcript holds ${entryCount(extent)} from ${DateTime.formatIsoDateUtc(extent.firstAt)} to ${DateTime.formatIsoDateUtc(extent.lastAt)} UTC: ${holds}. What dropped out of your context is still there: transcript_search before saying you don't know or don't remember something said earlier, and transcript_sql for what you did, when, or how often.
</transcript>`;
};
