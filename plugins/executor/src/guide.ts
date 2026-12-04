import type { GuidePage } from "@gloaming/caw-plugin-sdk/plugin";
import type { WatchTemplate } from "./watch-template.ts";
import { templates } from "./watch-template.ts";

const describeTemplate = (template: WatchTemplate): string =>
  [
    `  ${template.name}: ${template.summary}`,
    ...template.params.map((param) => `      --param ${param.name}=<...>  ${param.summary}`),
    `      Event fields: ${template.fields.map((field) => field.path).join(", ")}`,
  ].join("\n");

export const executorGuide: GuidePage = {
  topic: "executor",
  summary: "Watches: Executor programs run on a schedule that publish Events, such as new emails",
  body: `Executor hosts the person's app connections (Gmail and others). A Watch is a
named Executor program that Caw runs every N seconds; each item it finds is
logged as an Event \`executor.<watch name>\`, which a Trigger can react to.

Propose a Watch and add it only after the person agreed to it, as with
Triggers. Say what it watches, how often, and what will happen on each Event.

Commands:
  caw executor watch add <name> (--template <template> [--param key=value]...
                                 | --program <file>) [--every <seconds>]
      <name> is a-z, 0-9 and _, and is the Event name: \`inbox\` publishes
      \`executor.inbox\`. --every defaults to 60 (at least 10). The first run
      starts at once.
  caw executor watch list      Each Watch, its Event type, last run and error
  caw executor watch run <name>
      Runs it now and prints the Events it published; use it to test.
  caw executor watch remove <name>

Templates:
${templates.map(describeTemplate).join("\n")}

A template's first run only records where the mailbox (or app) is now, so it
publishes nothing; later runs publish what arrived since.

Your own program (--program <file>) is Executor JavaScript, the same as
\`executor execute\` runs: tools are async functions such as
\`tools.gmail.api.users.gmailUsersGetProfile(...)\`. Find them with
\`executor search <words>\` and their inputs with \`executor describe <path>\`.
\`state\` holds what the last successful run returned as state (null at
first). The program returns:
  { events: [{ key: "<unique per item>", data: { ... } }], state: <JSON>,
    warnings?: ["..."] }
Caw logs each event with its key (a key already logged is skipped, so a
repeated run publishes nothing twice), then saves state. A run that throws
or returns another shape publishes nothing and keeps the state. A tool call
that needs the person's approval fails the run: Caw cannot approve it.

Example, after the person agreed:
  caw executor watch add inbox --template gmail-inbox --param account=me@example.com
  caw trigger add --on executor.inbox --where account=me@example.com \\
    --if "It asks me to do something this week" \\
    "Summarise the email and propose a reply."

Settings: caw plugin set executor command=<path to executor> (default: executor
on the daemon's PATH).`,
};
