import type { Agent } from "@gloaming/caw-plugin-sdk/agent";
import { AgentDescription } from "@gloaming/caw-plugin-sdk/agent";
import { CurrentCliContext, fromCommand } from "@gloaming/caw-plugin-sdk/cli-command";
import { AgentId, ProfileName } from "@gloaming/caw-plugin-sdk/ids";
import { CliCommandError } from "@gloaming/caw-plugin-sdk/plugin";
import { defaultProfileName } from "@gloaming/caw-plugin-sdk/profile";
import { Console, Effect, Option, Schema } from "effect";
import { Argument, Command, Flag } from "effect/cli";
import { AgentControl } from "../agents/agent-control.ts";
import { CawHome } from "../home/caw-home.ts";
import { Registration, Registry } from "../plugins/registry.ts";
import { Agents } from "../store/agents.ts";
import { Conversations } from "../store/conversations.ts";

const failWith = (message: string) => Effect.fail(new CliCommandError({ message }));

const profileFlag = (description: string) =>
  Flag.String("profile").pipe(
    Flag.withSchema(ProfileName),
    Flag.optional,
    Flag.withDescription(description),
  );

/** Trims the flag's value first, so stray spaces from a shell do not fail it. */
const descriptionFlag = (description: string) =>
  Flag.String("description").pipe(
    Flag.withSchema(Schema.Trim.pipe(Schema.decodeTo(AgentDescription))),
    Flag.optional,
    Flag.withDescription(description),
  );

/** The Agent's line, then its description, if any, and its Workspace. */
const describeAgent = (agent: Agent, workspace: string) =>
  [
    `${agent.id}  ${agent.name}  ${Option.getOrElse(agent.profile, () => defaultProfileName)}`,
    ...Option.toArray(Option.map(agent.description, (description) => `  ${description}`)),
    `  Workspace: ${workspace}`,
  ].join("\n");

/** Core's `caw agent add | list | set`: Agents, their purpose, description, name and profile. */
export const agentCommand = Effect.gen(function* () {
  const agents = yield* Agents;
  const conversations = yield* Conversations;
  const control = yield* AgentControl;
  const registry = yield* Registry;
  const home = yield* CawHome;

  /** `default` always exists; any other profile only when an enabled Plugin serves it. */
  const requireProfile = Effect.fn("AgentCommand.requireProfile")(function* (name: ProfileName) {
    const lookups = (yield* registry.all).filter(Registration.$is("Profiles"));
    const found = yield* Effect.forEach(lookups, (entry) => entry.lookup(name));

    return yield* name === defaultProfileName || found.some(Option.isSome)
      ? Effect.void
      : failWith(`No profile named ${name}. Run \`caw profile list\`.`);
  });

  /** The named Agent, or the one the invoking Conversation is bound to. */
  const resolve = Effect.fn("AgentCommand.resolve")(function* (flag: Option.Option<AgentId>) {
    const { conversationId } = yield* CurrentCliContext;

    const id = Option.isSome(flag)
      ? flag
      : yield* Option.match(conversationId, {
          onNone: () => Effect.succeedNone,
          onSome: (conversation) =>
            Effect.map(
              conversations.get(conversation),
              Option.map((found) => found.agentId),
            ),
        });

    if (Option.isNone(id)) {
      return yield* failWith("Pass --agent <id>; there is no CAW_CONVERSATION_ID here.");
    }

    const found = yield* agents.get(id.value);

    if (Option.isNone(found)) {
      return yield* failWith(`No agent ${id.value}. Run \`caw agent list\`.`);
    }

    return found.value;
  });

  const add = Command.make(
    "add",
    {
      name: Argument.String("name").pipe(Argument.withSchema(Schema.NonEmptyString)),
      purpose: Flag.String("purpose").pipe(
        Flag.optional,
        Flag.withDescription("What the agent is for; written to its Workspace's CLAUDE.md"),
      ),
      description: descriptionFlag(
        "One line saying what the agent does, shown to people and to the Main Agent",
      ),
      profile: profileFlag("The Harness profile; default when not set"),
    },
    ({ name, purpose, description, profile }) =>
      Effect.gen(function* () {
        if (Option.isSome(profile)) {
          yield* requireProfile(profile.value);
        }

        const agent = yield* control
          .create({ name, purpose, description, profile })
          .pipe(
            Effect.catchTag("HostFileError", (error) =>
              failWith(`Writing the purpose failed: ${error.message}`),
            ),
          );

        return yield* Console.log(agent.id);
      }),
  ).pipe(Command.withDescription("Add an Agent and print its id"));

  const list = Command.make("list", {}, () =>
    Effect.gen(function* () {
      const all = yield* agents.list;

      yield* Console.log(
        all.length === 0
          ? "No agents."
          : all.map((agent) => describeAgent(agent, home.workspace(agent.id))).join("\n"),
      );
    }),
  ).pipe(Command.withDescription("List Agents: id, name, profile, description and Workspace"));

  const set = Command.make(
    "set",
    {
      agent: Flag.String("agent").pipe(
        Flag.withSchema(AgentId),
        Flag.optional,
        Flag.withDescription("The Agent id; defaults to the Agent of CAW_CONVERSATION_ID"),
      ),
      name: Flag.String("name").pipe(Flag.withSchema(Schema.NonEmptyString), Flag.optional),
      description: descriptionFlag("One line saying what the agent does"),
      profile: profileFlag(
        "The Harness profile; the next message in each Conversation starts a new Session",
      ),
    },
    ({ agent, name, description, profile }) =>
      Effect.gen(function* () {
        if (Option.isNone(name) && Option.isNone(description) && Option.isNone(profile)) {
          return yield* failWith("Pass --name, --description or --profile.");
        }

        const found = yield* resolve(agent);
        const lines: Array<string> = [];

        if (Option.isSome(profile)) {
          yield* requireProfile(profile.value);
        }

        if (Option.isSome(name)) {
          yield* agents.setName(found.id, name.value);
          lines.push(`Name of ${found.id} is now ${name.value}.`);
        }

        if (Option.isSome(description)) {
          yield* agents.setDescription(found.id, description.value);
          lines.push(`Description of ${found.id} is now: ${description.value}`);
        }

        if (Option.isSome(profile)) {
          yield* agents.setProfile(found.id, profile);
          lines.push(
            `Profile of ${found.id} is now ${profile.value}; the next message in each of its conversations starts a new Session.`,
          );
        }

        return yield* Console.log(lines.join("\n"));
      }),
  ).pipe(Command.withDescription("Change an Agent's name, description or profile"));

  return fromCommand(
    Command.make("agent").pipe(
      Command.withDescription("Add, list or change Agents"),
      Command.withSubcommands([add, list, set]),
    ),
    "Add, list or change Agents",
  );
});
