import type { GuidePage } from "@gloaming/caw-plugin-sdk/plugin";

export const triggersGuide: GuidePage = {
  topic: "triggers",
  summary: "Triggers: work you do when a matching Event is logged, agreed with the person",
  body: `A Trigger is your standing instruction to act when something happens: when an
Event of a type is logged (see \`caw guide events\`), its field filters hold and,
if it has one, a small model judges that its condition holds, the prompt is
delivered to a Conversation as a <task>, with why it matched and the Event as an
<event> block. The task follows the Conversation's Reply mode, as Schedules do.

A Trigger acts without the person asking each time, so agree on it first:
propose the Event type, the filters, the condition and what you will do, and run
\`caw trigger add\` only after the person says yes. When they asked for exactly
that Trigger, that is the agreement.

Find what you can react to:
  caw event kinds             every Event type Plugins declare, with its fields
  caw executor watch list     the executor.<name> Event each Executor Watch logs
  caw event list --type <t>   recent Events of a type, with their seq

Commands:
  caw trigger add --on <type> [--where <path>=<value> | --where <path>~<text>]...
                  [--if "<condition>"] [--max-per-hour <n>] [--conversation <id>]
                  "<prompt>"
      --where filters on a dotted path into the data (to.0 indexes a list): = is
      an exact match, ~ a case-insensitive "contains". Every filter must hold.
      Filters cost nothing; use them before --if, which asks a small model about
      each Event that passes them.
      --max-per-hour (default 10) skips firings past the limit, so a Trigger
      that its own work sets off again cannot loop.
      The Conversation defaults to the top-level Conversation you are in; pass
      --conversation <id> in a Background Turn or to target another one.
  caw trigger check <id> <seq>
      Judges a logged Event against the Trigger's filters and condition and
      prints the verdict and reason. It delivers and records nothing: use it to
      try a condition on real Events with the person.
  caw trigger list [--conversation <id>]
      Each Trigger with its filters, condition, limit, last delivery and the
      number delivered in the last 24 hours.
  caw trigger remove <id>

A Trigger reacts only to Events logged after it was added. It fires at most
once per Event, and a delivery cut short by a restart is delivered again.

Example, for "when a new email about coding arrives, prioritize it":
  caw executor watch list   (a gmail-inbox Watch named inbox logs executor.inbox,
                            with account, from, subject...; see caw guide executor)
  caw trigger add --on executor.inbox --where account=me@example.com \\
    --if "the email is about programming or code review" \\
    "Read this email, decide how urgent it is and tell me if I should answer today."
  caw event list --type executor.inbox
  caw trigger check trg_abc123defg 42`,
};
