import { SessionOwner } from "@gloaming/caw-plugin-sdk/conversation";
import type { CawEvent } from "@gloaming/caw-plugin-sdk/events";
import { HarnessEvent } from "@gloaming/caw-plugin-sdk/harness";
import type { ChannelName, SessionId } from "@gloaming/caw-plugin-sdk/ids";
import { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { Caw } from "@gloaming/caw-plugin-sdk/plugin";
import { Effect, Match, Ref, Stream } from "effect";
import { WebStreamEvent } from "./web-message.ts";

/**
 * Reports every tool call of a Session open in one of `channel`'s chats,
 * keyed by the chat's external id (the Agent's id), for as long as the
 * calling scope lasts. Sessions that opened before it started are not seen.
 */
export const trackToolCalls = Effect.fn("trackToolCalls")(function* (
  channel: ChannelName,
  report: (chat: AgentId, event: WebStreamEvent) => Effect.Effect<void>,
) {
  const caw = yield* Caw;
  const chats = yield* Ref.make(new Map<SessionId, AgentId>());

  const forget = (sessionId: SessionId) =>
    Ref.update(chats, (all) => {
      const next = new Map(all);

      next.delete(sessionId);

      return next;
    });

  const handle = (event: CawEvent) =>
    Match.value(event).pipe(
      Match.tag("SessionOpened", ({ session }) =>
        SessionOwner.match(session.owner, {
          // A Background Turn has no chat to report to.
          Background: () => Effect.void,
          Conversation: ({ conversationId }) =>
            caw.conversation(conversationId).pipe(
              Effect.flatMap((conversation) =>
                conversation.channel === channel
                  ? Ref.update(chats, (all) =>
                      new Map(all).set(session.id, AgentId.make(conversation.externalId)),
                    )
                  : Effect.void,
              ),
              Effect.catchTag("ConversationNotFound", (error) =>
                Effect.logWarning("A Session opened in an unknown Conversation", error),
              ),
            ),
        }),
      ),
      Match.tag("HarnessEventReceived", ({ sessionId, event: harnessEvent }) =>
        Effect.gen(function* () {
          const chat = (yield* Ref.get(chats)).get(sessionId);

          if (chat === undefined || !HarnessEvent.$is("ToolCall")(harnessEvent)) {
            return;
          }

          yield* report(
            chat,
            WebStreamEvent.cases.ToolCall.make({
              id: harnessEvent.id,
              name: harnessEvent.name,
              input: harnessEvent.input,
            }),
          );
        }),
      ),
      Match.tag("SessionClosed", ({ sessionId }) => forget(sessionId)),
      Match.tag("SessionLost", ({ sessionId }) => forget(sessionId)),
      Match.orElse(() => Effect.void),
    );

  yield* Effect.forkScoped(Stream.runForEach(caw.events, handle));
});
