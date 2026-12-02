import { DateTime, Option } from "effect";

/** Where the Dream starts reading: right after the last Dream began, or the first entry. */
const readFrom = (since: Option.Option<DateTime.Utc>): string =>
  Option.match(since, {
    onNone: () => "from the start: transcript_read with from 1",
    onSome: (at) =>
      `since your last Dream began: transcript_read with from "${DateTime.formatIso(at)}"`,
  });

/**
 * The fixed instructions of a Dream, which runs as a Background Turn: read
 * the Transcript since the last Dream and rewrite Memories to match it.
 */
export const dreamPrompt = (since: Option.Option<DateTime.Utc>): string =>
  `<dream>
This is a Dream: an offline pass over your Memories while nobody is talking to you. Nothing you write here is posted; only your final summary goes to Caw's log. Take the time it needs and do the work with your tools.

1. Read your transcript ${readFrom(since)}. Keep calling transcript_read with from set to the last #seq you saw plus one until nothing is left. Use transcript_search when you need older context.
2. Read your Memories: memory_list, then memory_read every Memory the transcript touches.
3. Then fix your Memories:
   - Merge duplicates. Keep one Memory per person, project or topic: move what the others say into it with memory_update, then memory_forget them.
   - Correct what the transcript contradicts. What was said last wins: rewrite the Memory so it states only what holds now, without the outdated value.
   - Forget what is stale: plans that have happened, facts that no longer hold, details nobody will need again.
   - Save what the transcript says that is worth remembering and no Memory holds yet, in the Memory for its person, project or topic.
   - Pin only what every Conversation needs, within the pin budget; unpin the rest.
4. Finish with a short summary of what you changed, one line per change, or "No changes." when nothing needed it.
</dream>`;
