import { Cause, Effect, Match, Option, Ref, Stream } from "effect";
import { SessionOwner } from "@gloaming/caw-plugin-sdk/conversation";
import type { CawEvent } from "@gloaming/caw-plugin-sdk/events";
import type { AgentId, ConversationId, SessionId } from "@gloaming/caw-plugin-sdk/ids";
import { Caw } from "@gloaming/caw-plugin-sdk/plugin";
import { EntryDraft } from "./entry-draft.ts";
import type { SaidKind } from "./transcript-entry.ts";
import { agentAuthor, scheduleAuthor } from "./transcript-entry.ts";
import { TranscriptStore } from "./transcript-store.ts";
import type { WorkSessions } from "./work-sessions.ts";
import { closed, harnessStep, opened } from "./work-sessions.ts";

/**
 * Appends what is said in every Conversation to its Agent's Transcript, until
 * the calling scope closes; with `recordWork`, also every tool call and result
 * and each Background Turn's prompt and text. One subscriber handles Events in
 * order, so each Agent's entries are numbered in the order they happened.
 * Work in a Session that opened before the recorder started is not recorded.
 */
export const recordTranscript = Effect.fn("recordTranscript")(function* (recordWork: boolean) {
  const caw = yield* Caw;
  const store = yield* TranscriptStore;
  const sessions = yield* Ref.make<WorkSessions>(new Map());

  const agentOf = (conversationId: ConversationId) =>
    caw.conversation(conversationId).pipe(
      Effect.map((conversation) => Option.some(conversation.agentId)),
      Effect.catchTag("ConversationNotFound", () =>
        Effect.as(
          Effect.logWarning("No Conversation for a transcript entry").pipe(
            Effect.annotateLogs({ conversationId }),
          ),
          Option.none<AgentId>(),
        ),
      ),
    );

  /** The entry for something said in a Conversation, owned by the Agent it is bound to. */
  const said = (conversationId: ConversationId, kind: SaidKind, author: string, text: string) =>
    agentOf(conversationId).pipe(
      Effect.map(
        Option.map((agentId) => EntryDraft.Said({ agentId, conversationId, kind, author, text })),
      ),
    );

  const open = (sessionId: SessionId, owner: SessionOwner): Effect.Effect<void> =>
    SessionOwner.match(owner, {
      Background: ({ agentId }) =>
        Ref.update(sessions, (all) =>
          opened(all, sessionId, { agentId, conversationId: Option.none() }),
        ),
      Conversation: ({ conversationId }) =>
        agentOf(conversationId).pipe(
          Effect.flatMap(
            Option.match({
              onNone: () => Effect.void,
              onSome: (agentId) =>
                Ref.update(sessions, (all) =>
                  opened(all, sessionId, { agentId, conversationId: Option.some(conversationId) }),
                ),
            }),
          ),
        ),
    });

  const forget = (sessionId: SessionId) =>
    Effect.as(
      Ref.update(sessions, (all) => closed(all, sessionId)),
      Option.none<EntryDraft>(),
    );

  /** The entry a piece of work adds, keeping track of the Sessions it happens in. */
  const workFor = (event: CawEvent): Effect.Effect<Option.Option<EntryDraft>> =>
    Match.value(event).pipe(
      Match.tag("SessionOpened", ({ session }) =>
        Effect.as(open(session.id, session.owner), Option.none<EntryDraft>()),
      ),
      Match.tag("SessionClosed", ({ sessionId }) => forget(sessionId)),
      Match.tag("SessionLost", ({ sessionId }) => forget(sessionId)),
      Match.tag("BackgroundTurnStarted", ({ sessionId, agentId, prompt }) =>
        Effect.succeedSome(EntryDraft.BackgroundPrompt({ agentId, sessionId, prompt })),
      ),
      Match.tag("HarnessEventReceived", ({ sessionId, event: harnessEvent }) =>
        Ref.modify(sessions, (all) => {
          const step = harnessStep(all, sessionId, harnessEvent);

          return [step.draft, step.sessions];
        }),
      ),
      Match.orElse(() => Effect.succeedNone),
    );

  /** The entry an Event adds, or `None` for Events that add nothing. */
  const entryFor = (event: CawEvent): Effect.Effect<Option.Option<EntryDraft>> =>
    Match.value(event).pipe(
      Match.tag("MessageReceived", ({ conversation, message }) =>
        Effect.succeedSome(
          EntryDraft.Said({
            agentId: conversation.agentId,
            conversationId: conversation.id,
            kind: "message",
            author: message.author.name,
            text: message.text,
          }),
        ),
      ),
      Match.tag("ReplySent", ({ conversationId, text }) =>
        said(conversationId, "reply", agentAuthor, text),
      ),
      Match.tag("TaskDelivered", ({ conversationId, prompt }) =>
        said(conversationId, "task", scheduleAuthor, prompt),
      ),
      Match.orElse((other) => (recordWork ? workFor(other) : Effect.succeedNone)),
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
