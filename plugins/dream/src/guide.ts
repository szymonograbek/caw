import type { GuidePage } from "@gloaming/caw-plugin-sdk/plugin";

export const dreamGuide: GuidePage = {
  topic: "dream",
  summary: "Dreams: offline passes that rewrite your Memories from the transcript",
  body: `A Dream is an offline pass over an Agent's Memories. It runs as a background
task in a Session of its own, so it spends none of a chat's context and posts
nothing. It reads the transcript since the last Dream, then merges duplicate
Memories, corrects the ones the transcript contradicts, forgets stale ones,
saves what is missing and keeps pins within the budget. In agent Memories it
cites the transcript entry behind each fact as #<seq>; global Memories carry
none, because each Agent numbers its own transcript. It ends with a short
summary of what changed.

When an Agent has had activity since its last Dream, a Dream runs at most once
every 24 hours (the plugin's everyHours setting; enabled=false stops them).
Only one Dream runs per Agent at a time.

Commands:
  caw dream run [--agent <id>]   Dream now and print the summary
                                 (--agent defaults to the Agent of
                                 CAW_CONVERSATION_ID)
  caw dream status               Each Agent's last Dream and last activity

Settings: caw plugin set dream everyHours=<n> | enabled=<true|false>`,
};
