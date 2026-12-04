import { Console, DateTime, Effect, Option, Result } from "effect";
import { Argument, Command, Flag } from "effect/cli";
import { CurrentCliContext, fromCommand } from "@gloaming/caw-plugin-sdk/cli-command";
import type { Conversation } from "@gloaming/caw-plugin-sdk/conversation";
import { EventSeq, EventType } from "@gloaming/caw-plugin-sdk/event-log";
import { ConversationId } from "@gloaming/caw-plugin-sdk/ids";
import { CliCommandError, Caw } from "@gloaming/caw-plugin-sdk/plugin";
import { BackgroundFirings } from "./background-firings.ts";
import { hasLogged } from "./event-lookup.ts";
import { parseFilter, printFilter } from "./filter.ts";
import { MaxPerHour, parseFiringRef, TriggerId } from "./trigger.ts";
import type { TriggerSummary } from "./triggers.ts";
import { Triggers } from "./triggers.ts";
import { Verdict } from "./verdict.ts";

const usageError = (message: string) => new CliCommandError({ message });

const describeTrigger = ({ trigger, activity }: TriggerSummary): string => {
  const filters = trigger.filters.map((filter) => `  where ${printFilter(filter)}`).join("");

  const condition = Option.match(trigger.condition, {
    onNone: () => "",
    onSome: (text) => `  if "${text}"`,
  });

  const last = Option.match(activity.lastDeliveredAt, {
    onNone: () => "never",
    onSome: DateTime.formatIso,
  });

  const mode = trigger.mode === "background" ? "  background" : "";

  return [
    `${trigger.id}  on ${trigger.eventType}${filters}${condition}  max ${trigger.maxPerHour}/hour${mode}  conversation ${trigger.conversationId}`,
    `    last delivered ${last}, ${activity.firedSince} fired in the last 24 hours`,
    `    ${trigger.prompt}`,
  ].join("\n");
};

const describeVerdict = (id: TriggerId, seq: EventSeq, verdict: Verdict): string => {
  const subject = `Event ${seq}`;

  return Verdict.$match(verdict, {
    OtherType: () => `${subject} is not of the type Trigger ${id} reacts to.`,
    FilterMissed: ({ filter }) =>
      `${subject} does not match Trigger ${id}: --where ${printFilter(filter)} does not hold.`,
    ConditionUnmet: ({ reason }) => `${subject} does not match Trigger ${id}: ${reason}`,
    Matched: ({ reason }) =>
      Option.match(reason, {
        onNone: () => `${subject} matches Trigger ${id}; it has no condition.`,
        onSome: (text) => `${subject} matches Trigger ${id}: ${text}`,
      }),
  });
};

/** The top-level Conversation: the Conversation itself, or a thread's parent. */
const rootOf = (conversation: Conversation): ConversationId =>
  Option.getOrElse(conversation.parentId, () => conversation.id);

/** `caw trigger add | list | remove | check`. */
export const triggerCommand = Effect.gen(function* () {
  const caw = yield* Caw;
  const triggers = yield* Triggers;
  const background = yield* BackgroundFirings;

  const findConversation = (id: ConversationId) =>
    caw.conversation(id).pipe(Effect.mapError(() => usageError(`No Conversation ${id}.`)));

  /** `--conversation`, or the top-level Conversation of the Session running the CLI. */
  const targetConversation = (flag: Option.Option<ConversationId>) =>
    Option.match(flag, {
      onSome: findConversation,
      onNone: () =>
        Effect.gen(function* () {
          const context = yield* CurrentCliContext;

          const current = yield* Effect.fromOption(context.conversationId).pipe(
            Effect.mapError(() =>
              usageError("Pass --conversation <id>; there is no CAW_CONVERSATION_ID here."),
            ),
          );

          const conversation = yield* findConversation(current);

          return yield* findConversation(rootOf(conversation));
        }),
    });

  const add = Command.make(
    "add",
    {
      on: Flag.String("on").pipe(
        Flag.withSchema(EventType),
        Flag.withDescription("The Event type to react to, e.g. executor.inbox"),
      ),
      where: Flag.String("where").pipe(
        Flag.atLeast(0),
        Flag.withDescription(
          "A field filter, repeatable: <path>=<value> (exact) or <path>~<text> (contains, any case)",
        ),
      ),
      condition: Flag.String("if").pipe(
        Flag.optional,
        Flag.withDescription(
          'A plain-language condition a small model checks, e.g. "it is about coding"',
        ),
      ),
      maxPerHour: Flag.Int("max-per-hour").pipe(
        Flag.withSchema(MaxPerHour),
        Flag.withDefault(10),
        Flag.withDescription("Firings an hour before the rest are skipped (default 10)"),
      ),
      conversation: Flag.String("conversation").pipe(
        Flag.withSchema(ConversationId),
        Flag.optional,
        Flag.withDescription(
          "Where the work is delivered (default: the top-level Conversation of CAW_CONVERSATION_ID)",
        ),
      ),
      background: Flag.Boolean("background").pipe(
        Flag.withDefault(false),
        Flag.withDescription(
          'Work on each firing in a Background Turn nobody sees, and post to the Conversation only by running `caw trigger tell <ref> "<message>"` when the person needs to know',
        ),
      ),
      prompt: Argument.String("prompt").pipe(
        Argument.withDescription("What you are asked to do with each matching Event"),
      ),
    },
    (input) =>
      Effect.gen(function* () {
        const filters = yield* Effect.forEach(input.where, (text) =>
          Result.match(parseFilter(text), {
            onFailure: (message) => Effect.fail(usageError(message)),
            onSuccess: Effect.succeed,
          }),
        );

        const conversation = yield* targetConversation(input.conversation);

        const trigger = yield* triggers.add({
          agentId: conversation.agentId,
          conversationId: conversation.id,
          eventType: input.on,
          filters,
          condition: input.condition,
          prompt: input.prompt,
          maxPerHour: input.maxPerHour,
          mode: input.background ? "background" : "chat",
        });

        const logged = yield* hasLogged(caw.eventLog, input.on);

        yield* Console.log(
          `Added Trigger ${trigger.id} on ${trigger.eventType} for Conversation ${trigger.conversationId}.`,
        );

        if (!logged) {
          yield* Console.log(
            `No ${input.on} Event is in the log yet. Check the type in \`caw event kinds\` or in the guide of the Plugin that logs it (some Plugins, such as executor, name types after what you set up); it may also be disabled or misspelt.`,
          );
        }
      }),
  ).pipe(
    Command.withDescription(
      "Add a Trigger the person agreed to. Propose it first (the Event, filters, condition and what you will do) and add it only once they say yes.",
    ),
  );

  const list = Command.make(
    "list",
    {
      conversation: Flag.String("conversation").pipe(
        Flag.withSchema(ConversationId),
        Flag.optional,
        Flag.withDescription("Only this Conversation's (default: every Trigger)"),
      ),
    },
    ({ conversation }) =>
      Effect.gen(function* () {
        const summaries = yield* triggers.list(conversation);

        yield* Console.log(
          summaries.length === 0 ? "No Triggers." : summaries.map(describeTrigger).join("\n"),
        );
      }),
  ).pipe(Command.withDescription("List Triggers, oldest first, with how often they fired"));

  const remove = Command.make(
    "remove",
    { id: Argument.String("id").pipe(Argument.withSchema(TriggerId)) },
    ({ id }) =>
      Effect.gen(function* () {
        const removed = yield* triggers.remove(id);

        yield* removed
          ? Console.log(`Removed Trigger ${id}.`)
          : Effect.fail(usageError(`No Trigger ${id}.`));
      }),
  ).pipe(Command.withDescription("Remove a Trigger"));

  const check = Command.make(
    "check",
    {
      id: Argument.String("id").pipe(Argument.withSchema(TriggerId)),
      seq: Argument.Int("seq").pipe(Argument.withSchema(EventSeq)),
    },
    ({ id, seq }) =>
      triggers.check(id, seq).pipe(
        Effect.flatMap((verdict) => Console.log(describeVerdict(id, seq, verdict))),
        Effect.catchTags({
          TriggerNotFound: () => Effect.fail(usageError(`No Trigger ${id}.`)),
          EventNotFound: () =>
            Effect.fail(usageError(`No Event ${seq} in the log; see \`caw event list\`.`)),
          ConditionCheckFailed: () =>
            Effect.fail(usageError(`The condition check failed for Event ${seq}; try again.`)),
        }),
      ),
  ).pipe(
    Command.withDescription(
      "Judge a logged Event against a Trigger's filters and condition; delivers and records nothing",
    ),
  );

  const tell = Command.make(
    "tell",
    {
      ref: Argument.String("ref").pipe(
        Argument.withDescription(
          "The firing, as the Background Turn's prompt names it: <trigger id>:<seq>",
        ),
      ),
      message: Argument.String("message").pipe(
        Argument.withDescription("What the person needs to know"),
      ),
    },
    (input) =>
      Effect.gen(function* () {
        const ref = yield* Result.match(parseFiringRef(input.ref), {
          onFailure: (message) => Effect.fail(usageError(message)),
          onSuccess: Effect.succeed,
        });

        const context = yield* CurrentCliContext;

        const agentId = yield* Effect.fromOption(context.agentId).pipe(
          Effect.mapError(() =>
            usageError(
              `Run this in the Background Turn of ${input.ref}; there is no CAW_AGENT_ID here.`,
            ),
          ),
        );

        yield* background.tell({ ref, agentId, message: input.message }).pipe(
          Effect.catchTags({
            FiringNotFound: () => Effect.fail(usageError(`No firing ${input.ref}.`)),
            ChatFiring: () =>
              Effect.fail(
                usageError(
                  `${input.ref} is a firing of a chat Trigger, which is already delivered to the chat.`,
                ),
              ),
            NotTriggerAgent: ({ agentId: owner }) =>
              Effect.fail(
                usageError(
                  `Only Agent ${owner}, whose Trigger it is, can tell about ${input.ref}.`,
                ),
              ),
            FiringFinished: () =>
              Effect.fail(usageError(`The Background Turn of ${input.ref} has ended.`)),
            ConversationNotFound: ({ conversationId }) =>
              Effect.fail(
                usageError(`Conversation ${conversationId} is gone, so its Trigger was removed.`),
              ),
          }),
        );

        yield* Console.log(`Passed on to the person in the Trigger's Conversation.`);
      }),
  ).pipe(
    Command.withDescription(
      "From a background Trigger's Turn, pass a message on to the person in the Trigger's Conversation; run it only when they need to know",
    ),
  );

  return fromCommand(
    Command.make("trigger").pipe(
      Command.withDescription(
        "Manage Triggers: work an Agent does when a matching Event is logged",
      ),
      Command.withSubcommands([add, list, remove, check, tell]),
    ),
    "React to logged Events with Triggers",
  );
});
