import type { CawEvent } from "@gloaming/caw-plugin-sdk/events";
import type { ConversationId } from "@gloaming/caw-plugin-sdk/ids";
import { Caw } from "@gloaming/caw-plugin-sdk/plugin";
import { Cause, Effect, Match, Stream } from "effect";
import { Dreamer } from "./dreamer.ts";

/**
 * Notes, until the calling scope closes, each time something is said in an
 * Agent's Conversations: a person's message, a reply or a scheduled task.
 * Background Turns post nothing, so a Dream never makes another one due.
 */
export const trackActivity = Effect.gen(function* () {
  const caw = yield* Caw;
  const dreamer = yield* Dreamer;

  const inConversation = (conversationId: ConversationId) =>
    caw.conversation(conversationId).pipe(
      Effect.flatMap((conversation) => dreamer.noteActivity(conversation.agentId)),
      Effect.catchTag("ConversationNotFound", () =>
        Effect.logWarning("Activity in an unknown Conversation").pipe(
          Effect.annotateLogs({ conversationId }),
        ),
      ),
    );

  const note = (event: CawEvent) =>
    Match.value(event).pipe(
      Match.tag("MessageReceived", ({ conversation }) =>
        dreamer.noteActivity(conversation.agentId),
      ),
      Match.tag("ReplySent", ({ conversationId }) => inConversation(conversationId)),
      Match.tag("TaskDelivered", ({ conversationId }) => inConversation(conversationId)),
      Match.orElse(() => Effect.void),
    );

  yield* Effect.forkScoped(
    Stream.runForEach(caw.events, (event) =>
      note(event).pipe(
        Effect.catchCause((cause) =>
          Cause.hasInterruptsOnly(cause)
            ? Effect.interrupt
            : Effect.logError("Noting activity failed", cause),
        ),
      ),
    ),
  );
});
