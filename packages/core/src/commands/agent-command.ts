import type { Agent } from "@gloaming/caw-plugin-sdk/agent";
import { CurrentCliContext, fromCommand } from "@gloaming/caw-plugin-sdk/cli-command";
import { AgentId, ProfileName } from "@gloaming/caw-plugin-sdk/ids";
import { CliCommandError } from "@gloaming/caw-plugin-sdk/plugin";
import { defaultProfileName } from "@gloaming/caw-plugin-sdk/profile";
import { Console, Effect, Option, Schema } from "effect";
import { Argument, Command, Flag } from "effect/cli";
import { AgentControl } from "../agents/agent-control.ts";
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

const describeAgent = (agent: Agent) =>
  `${agent.id}  ${agent.name}  ${Option.getOrElse(agent.profile, () => defaultProfileName)}`;

/** Core's `caw agent add | list | set`: Agents, their purpose, name and profile. */
export const agentCommand = Effect.gen(function* () {
  const agents = yield* Agents;
  const conversations = yield* Conversations;
  const control = yield* AgentControl;
  const registry = yield* Registry;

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
      profile: profileFlag("The Harness profile; default when not set"),
    },
    ({ name, purpose, profile }) =>
      Effect.gen(function* () {
        if (Option.isSome(profile)) {
          yield* requireProfile(profile.value);
        }

        const agent = yield* control
          .create({ name, purpose, profile })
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

      yield* Console.log(all.length === 0 ? "No agents." : all.map(describeAgent).join("\n"));
    }),
  ).pipe(Command.withDescription("List Agents: id, name and profile"));

  const set = Command.make(
    "set",
    {
      agent: Flag.String("agent").pipe(
        Flag.withSchema(AgentId),
        Flag.optional,
        Flag.withDescription("The Agent id; defaults to the Agent of CAW_CONVERSATION_ID"),
      ),
      name: Flag.String("name").pipe(Flag.withSchema(Schema.NonEmptyString), Flag.optional),
      profile: profileFlag(
        "The Harness profile; the next message in each Conversation starts a new Session",
      ),
    },
    ({ agent, name, profile }) =>
      Effect.gen(function* () {
        if (Option.isNone(name) && Option.isNone(profile)) {
          return yield* failWith("Pass --name <name> and/or --profile <name>.");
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

        if (Option.isSome(profile)) {
          yield* agents.setProfile(found.id, profile);
          lines.push(
            `Profile of ${found.id} is now ${profile.value}; the next message in each of its conversations starts a new Session.`,
          );
        }

        return yield* Console.log(lines.join("\n"));
      }),
  ).pipe(Command.withDescription("Rename an Agent or change its profile"));

  return fromCommand(
    Command.make("agent").pipe(
      Command.withDescription("Add, list or change Agents"),
      Command.withSubcommands([add, list, set]),
    ),
    "Add, list or change Agents",
  );
});
