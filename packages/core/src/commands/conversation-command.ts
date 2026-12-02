import { CurrentCliContext, fromCommand } from "@gloaming/caw-plugin-sdk/cli-command";
import type { Conversation } from "@gloaming/caw-plugin-sdk/conversation";
import { ReplyMode } from "@gloaming/caw-plugin-sdk/conversation";
import { AgentId, ConversationId } from "@gloaming/caw-plugin-sdk/ids";
import { CliCommandError } from "@gloaming/caw-plugin-sdk/plugin";
import { defaultProfileName } from "@gloaming/caw-plugin-sdk/profile";
import { Console, Effect, Option } from "effect";
import { Command, Flag } from "effect/cli";
import { ConversationPlaces } from "../routing/conversation-places.ts";
import { SessionPool } from "../sessions/session-pool.ts";
import { Agents } from "../store/agents.ts";
import { Conversations } from "../store/conversations.ts";
import { Sessions } from "../store/sessions.ts";

const conversationFlag = Flag.String("conversation").pipe(
  Flag.withSchema(ConversationId),
  Flag.optional,
  Flag.withDescription("The Conversation id; defaults to CAW_CONVERSATION_ID"),
);

const failWith = (message: string) => Effect.fail(new CliCommandError({ message }));

const describeConversation = (conversation: Conversation) =>
  `${conversation.id} (${conversation.channel} ${conversation.externalId})`;

/** Core's `caw conversation set | show`: the top-level Conversation's Agent and Reply mode. */
export const conversationCommand = Effect.gen(function* () {
  const conversations = yield* Conversations;
  const agents = yield* Agents;
  const places = yield* ConversationPlaces;
  const sessions = yield* Sessions;
  const pool = yield* SessionPool;

  /** The named Conversation, or the one the invoking Session runs in. */
  const resolve = Effect.fn("ConversationCommand.resolve")(function* (
    flag: Option.Option<ConversationId>,
  ) {
    const context = yield* CurrentCliContext;
    const id = Option.orElse(flag, () => context.conversationId);

    if (Option.isNone(id)) {
      return yield* failWith("Pass --conversation <id>; there is no CAW_CONVERSATION_ID here.");
    }

    const found = yield* conversations.get(id.value);

    if (Option.isNone(found)) {
      return yield* failWith(`No conversation ${id.value}.`);
    }

    return found.value;
  });

  const agentOf = Effect.fn("ConversationCommand.agentOf")(function* (conversation: Conversation) {
    const found = yield* agents.get(conversation.agentId);

    if (Option.isNone(found)) {
      return yield* Effect.die(`Conversation ${conversation.id} lost its Agent`);
    }

    return found.value;
  });

  /**
   * A Session's cwd and Memory belong to the Agent it opened under, so
   * rebinding closes the current Sessions; each Conversation's next message
   * starts a new one.
   */
  const bind = Effect.fn("ConversationCommand.bind")(function* (root: Conversation, id: AgentId) {
    const agent = yield* agents.get(id);

    if (Option.isNone(agent)) {
      return yield* failWith(`No agent ${id}. Run \`caw agent list\`.`);
    }

    yield* conversations.bindAgent(root.id, id);

    for (const conversation of yield* conversations.withThreads(root.id)) {
      const current = yield* sessions.current(conversation.id);

      if (Option.isSome(current)) {
        yield* pool.close(current.value.session.id, "reset");
      }
    }

    return `Conversation ${root.id} and its threads are now bound to agent ${id} (${agent.value.name}); their next message starts a new Session.`;
  });

  const set = Command.make(
    "set",
    {
      conversation: conversationFlag,
      agent: Flag.String("agent").pipe(
        Flag.withSchema(AgentId),
        Flag.optional,
        Flag.withDescription("Bind to this Agent; the next message starts a new Session"),
      ),
      replyMode: Flag.Literals("reply-mode", ReplyMode.literals).pipe(
        Flag.optional,
        Flag.withDescription("threaded: a thread per top-level message; inline: one Session"),
      ),
    },
    ({ conversation, agent, replyMode }) =>
      Effect.gen(function* () {
        if (Option.isNone(agent) && Option.isNone(replyMode)) {
          return yield* failWith("Pass --agent <id> and/or --reply-mode threaded|inline.");
        }

        // Threads follow both settings, so they always change on the top-level Conversation.
        const found = yield* resolve(conversation);
        const root = yield* places.root(found);
        const lines: Array<string> = [];

        if (Option.isSome(agent)) {
          lines.push(yield* bind(root, agent.value));
        }

        if (Option.isSome(replyMode)) {
          yield* conversations.setReplyMode(root.id, replyMode.value);
          lines.push(`Reply mode of ${root.id} is now ${replyMode.value}.`);
        }

        return yield* Console.log(lines.join("\n"));
      }),
  ).pipe(Command.withDescription("Change the Conversation's Agent or Reply mode"));

  const show = Command.make("show", { conversation: conversationFlag }, ({ conversation }) =>
    Effect.gen(function* () {
      const found = yield* resolve(conversation);
      const root = yield* places.root(found);
      const agent = yield* agentOf(found);
      const current = yield* sessions.current(found.id);

      yield* Console.log(
        [
          `Conversation ${describeConversation(found)}`,
          ...(root.id === found.id ? [] : [`Thread of ${describeConversation(root)}`]),
          `Reply mode: ${root.replyMode}`,
          `Agent: ${agent.id} (${agent.name})`,
          `Profile: ${Option.getOrElse(agent.profile, () => `${defaultProfileName} (not set)`)}`,
          Option.match(current, {
            onNone: () => "Session: none yet",
            onSome: ({ session }) =>
              `Session: ${session.id} (${session.status}, profile ${session.profile})`,
          }),
        ].join("\n"),
      );
    }),
  ).pipe(Command.withDescription("Show the Conversation's settings and current Session"));

  return fromCommand(
    Command.make("conversation").pipe(
      Command.withDescription("Show or change Conversation settings"),
      Command.withSubcommands([set, show]),
    ),
    "Show or change Conversation settings",
  );
});
