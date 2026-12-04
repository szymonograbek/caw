import { DateTime } from "effect";
import type { TranscriptExtent } from "./transcript-entry.ts";

const entryCount = ({ last }: TranscriptExtent): string =>
  last === 1 ? "1 entry (#1)" : `${last} entries (#1 to #${last})`;

/**
 * The system prompt section that tells a new Session how much its Transcript
 * holds, so the agent searches it instead of giving up on what left its context.
 */
export const transcriptNote = (extent: TranscriptExtent): string =>
  `<transcript>
Your Transcript holds ${entryCount(extent)} from ${DateTime.formatIsoDateUtc(extent.firstAt)} to ${DateTime.formatIsoDateUtc(extent.lastAt)} UTC: everything said in every Conversation bound to you. What dropped out of your context is still there: transcript_search before saying you don't know or don't remember something said earlier.
</transcript>`;
