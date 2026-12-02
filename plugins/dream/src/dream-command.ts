import { CurrentCliContext, fromCommand } from "@gloaming/caw-plugin-sdk/cli-command";
import { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { Caw, CliCommandError } from "@gloaming/caw-plugin-sdk/plugin";
import { Console, DateTime, Effect, Option } from "effect";
import { Command, Flag } from "effect/cli";
import type { DreamStatus } from "./dreamer.ts";
import { Dreamer } from "./dreamer.ts";

const failWith = (message: string) => Effect.fail(new CliCommandError({ message }));

const timeOf = (at: Option.Option<DateTime.Utc>, none: string) =>
  Option.match(at, { onNone: () => none, onSome: DateTime.formatIso });

const describeStatus = (status: DreamStatus) =>
  [
    `last dream ${timeOf(status.lastDreamAt, "never")}`,
    `last activity ${timeOf(status.lastActivityAt, "none")}`,
    ...(status.dreaming ? ["dreaming now"] : []),
  ].join("  ");

/** `caw dream run [--agent <id>]` and `caw dream status`. */
export const dreamCommand = Effect.gen(function* () {
  const caw = yield* Caw;
  const dreamer = yield* Dreamer;

  /** The named Agent, or the one the invoking Conversation is bound to. */
  const agentOf = Effect.fn("DreamCommand.agentOf")(function* (flag: Option.Option<AgentId>) {
    if (Option.isSome(flag)) {
      return flag.value;
    }

    const { conversationId } = yield* CurrentCliContext;

    if (Option.isNone(conversationId)) {
      return yield* failWith("Pass --agent <id>; there is no CAW_CONVERSATION_ID here.");
    }

    const conversation = yield* caw
      .conversation(conversationId.value)
      .pipe(
        Effect.catchTag("ConversationNotFound", () =>
          failWith(`No Conversation ${conversationId.value}.`),
        ),
      );

    return conversation.agentId;
  });

  const run = Command.make(
    "run",
    {
      agent: Flag.String("agent").pipe(
        Flag.withSchema(AgentId),
        Flag.optional,
        Flag.withDescription("The Agent id; defaults to the Agent of CAW_CONVERSATION_ID"),
      ),
    },
    ({ agent }) =>
      Effect.gen(function* () {
        const agentId = yield* agentOf(agent);

        const summary = yield* dreamer.dream(agentId).pipe(
          Effect.catchTags({
            AlreadyDreaming: () => failWith(`Agent ${agentId} is already dreaming.`),
            AgentNotFound: () => failWith(`No agent ${agentId}. Run \`caw agent list\`.`),
            HarnessError: (error) => failWith(`The Dream failed: ${error.message}`),
          }),
        );

        yield* Console.log(summary);
      }),
  ).pipe(Command.withDescription("Run a Dream for one Agent now and print its summary"));

  const status = Command.make("status", {}, () =>
    Effect.gen(function* () {
      const agents = yield* caw.agents;

      for (const agent of agents) {
        const found = yield* dreamer.status(agent.id);

        yield* Console.log(`${agent.id}  ${agent.name}  ${describeStatus(found)}`);
      }
    }),
  ).pipe(Command.withDescription("List each Agent's last Dream and last activity"));

  return fromCommand(
    Command.make("dream").pipe(
      Command.withDescription("Dreams: offline passes that tidy an Agent's Memories"),
      Command.withSubcommands([run, status]),
    ),
    "Run Dreams and see when each Agent last dreamt",
  );
});
