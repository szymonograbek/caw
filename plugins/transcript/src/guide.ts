import type { GuidePage } from "@gloaming/caw-plugin-sdk/plugin";

export const transcriptGuide: GuidePage = {
  topic: "transcript",
  summary: "Transcript: search everything said to and by you, in every Conversation",
  body: `Your Transcript records everything said to and by you: people's messages, your
replies and scheduled tasks, from every Conversation bound to you. It outlives
Sessions and compaction, so what dropped out of your context is still there.

Each new Session's system prompt says how many entries your Transcript holds
and the days they span, and reminds you to search it before saying you don't
know or don't remember something said earlier.

Tools:
  transcript_search  Full-text search, best match first (query, optional limit
                     up to 20). Entries with the exact phrase rank first.
  transcript_read    Entries in order with full text (from: a #seq, or an ISO
                     time to start at the first entry since then; optional
                     count up to 50); use it to read around a search hit.

Each line reads \`#<seq> <YYYY-MM-DD HH:mm> <author>: <text>\`. Times are UTC.
The author is the person's name, \`agent\` for your replies and \`schedule\` for
scheduled tasks. Seq numbers run 1, 2, 3… across all your Conversations.

The Transcript keeps what was said; Memories keep what you decided is worth
knowing. Save a fact you will need again as a Memory.`,
};
