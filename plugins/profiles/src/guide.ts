import type { GuidePage } from "@gloaming/caw-plugin-sdk/plugin";

export const profilesGuide: GuidePage = {
  topic: "profiles",
  summary: "Harness profiles: which Harness, model, effort, env and cwd an Agent runs with",
  body: `A Harness profile is a named set of Harness settings. Each Agent uses one; the
\`default\` profile applies when an Agent sets none, and you can redefine
\`default\` itself. A Session stays bound to the profile it started with.

Commands:
  caw profile add <name> --harness claude [--env K=V ...] [--model <model>]
                          [--effort <effort>] [--cwd <absolute dir>] [--settings-sources user,project,local]
      Creates the profile, or replaces every setting of the one with that name.
      --env is repeatable. --cwd replaces the Workspace as the Sessions' cwd.
      --settings-sources picks which Claude settings files load (default: all three).
  caw profile list
      Shows every profile. Env values are hidden; only their names are listed.
  caw profile remove <name>

Using a profile:
  caw agent set --profile <name>
      Switches the current Agent (the one CAW_CONVERSATION_ID is bound to) to the
      profile. The next message in each of its Conversations starts a new Session
      with the new settings.

Changing a profile with \`profile add\` affects only Sessions that start afterwards.`,
};
