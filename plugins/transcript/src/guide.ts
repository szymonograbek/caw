import type { GuidePage } from "@gloaming/caw-plugin-sdk/plugin";

export const transcriptGuide: GuidePage = {
  topic: "transcript",
  summary: "Transcript: search and query everything said to and by you, and what you did",
  body: `Your Transcript records everything said to and by you: people's messages, your
replies and scheduled tasks, from every Conversation bound to you. It also
records your work: each tool call and its result, and each background task's
prompt and text (the transcript plugin's recordWork setting, on by default).
It outlives Sessions and compaction, so what dropped out of your context is
still there.

Each new Session's system prompt says how many entries your Transcript holds
and the days they span, and reminds you to search it before saying you don't
know or don't remember something said earlier.

Tools:
  transcript_search  Full-text search, best match first (query, optional limit
                     up to 20). Entries with the exact phrase rank first.
  transcript_read    Entries in order with full text (from: a #seq, or an ISO
                     time to start at the first entry since then; optional
                     count up to 50); use it to read around a search hit.
  transcript_sql     One read-only SQLite SELECT over the views entries and
                     entries_fts, which hold only your entries: counts, time
                     ranges, which tools you called and what they returned.
                     Its description lists the columns.

transcript_search and transcript_read show what was said; pass include: all to
see your work too. Each line reads \`#<seq> <YYYY-MM-DD HH:mm> <who>: <text>\`.
Times are UTC. Who is the person's name, \`agent\` for your replies,
\`schedule\` for scheduled tasks, \`agent called Bash\` and \`Bash returned\` or
\`Bash failed\` for tool use, \`background task\` and \`agent (background)\` for
background tasks. Seq numbers run 1, 2, 3… across everything, so a work entry
also takes a number.

Example queries for transcript_sql:
  SELECT tool, count(*) FROM entries WHERE kind = 'tool_call'
    AND time >= '2026-12-01' GROUP BY tool
  SELECT seq, time, tool, text FROM entries WHERE is_error = 1
    ORDER BY seq DESC LIMIT 5
  SELECT seq, kind, text FROM entries_fts WHERE fts MATCH 'invoice'
    AND kind = 'message' ORDER BY rank LIMIT 10

Long work is cut: a tool call keeps its first 2,000 characters, a result its
first 3,000 and last 1,000, a background task's prompt and text their first
8,000. Calls to the Transcript's own tools are not recorded.

The Transcript keeps what was said and done; Memories keep what you decided is
worth knowing. Save a fact you will need again as a Memory.`,
};
