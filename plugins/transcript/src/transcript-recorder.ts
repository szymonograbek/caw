import { Cause, Effect, Match, Option, Stream } from "effect";
import type { CawEvent } from "@gloaming/caw-plugin-sdk/events";
import { Caw } from "@gloaming/caw-plugin-sdk/plugin";
import { agentAuthor, scheduleAuthor } from "./transcript-entry.ts";
import type { EntryDraft } from "./transcript-store.ts";
import { TranscriptStore } from "./transcript-store.ts";

/**
 * Appends what is said in every Conversation to its Agent's Transcript, until
 * the calling scope closes. One subscriber handles Events in order, so each
 * Agent's entries are numbered in the order they happened.
 */
export const recordTranscript = Effect.gen(function* () {
  const caw = yield* Caw;
  const store = yield* TranscriptStore;

  /** The entry for something said in a Conversation, owned by the Agent it is bound to. */
  const inConversation = (
    conversationId: EntryDraft["conversationId"],
    entry: Pick<EntryDraft, "kind" | "author" | "text">,
  ) =>
    caw.conversation(conversationId).pipe(
      Effect.map((conversation) =>
        Option.some({ ...entry, conversationId, agentId: conversation.agentId }),
      ),
      Effect.catchTag("ConversationNotFound", () =>
        Effect.as(
          Effect.logWarning("No Conversation for a transcript entry").pipe(
            Effect.annotateLogs({ conversationId }),
          ),
          Option.none(),
        ),
      ),
    );

  /** The entry an Event adds, or `None` for Events that say nothing. */
  const entryFor = (event: CawEvent): Effect.Effect<Option.Option<EntryDraft>> =>
    Match.value(event).pipe(
      Match.tag("MessageReceived", ({ conversation, message }) =>
        Effect.succeedSome<EntryDraft>({
          agentId: conversation.agentId,
          conversationId: conversation.id,
          kind: "message",
          author: message.author.name,
          text: message.text,
        }),
      ),
      Match.tag("ReplySent", ({ conversationId, text }) =>
        inConversation(conversationId, { kind: "reply", author: agentAuthor, text }),
      ),
      Match.tag("TaskDelivered", ({ conversationId, prompt }) =>
        inConversation(conversationId, { kind: "task", author: scheduleAuthor, text: prompt }),
      ),
      Match.orElse(() => Effect.succeedNone),
    );

  const record = (event: CawEvent) =>
    entryFor(event).pipe(
      Effect.flatMap(Option.match({ onNone: () => Effect.void, onSome: store.append })),
      // A failed entry is logged and skipped; the subscription keeps running.
      Effect.catchCause((cause) =>
        Cause.hasInterruptsOnly(cause)
          ? Effect.interrupt
          : Effect.logError("Recording a transcript entry failed", cause),
      ),
    );

  yield* Effect.forkScoped(Stream.runForEach(caw.events, record));
});
