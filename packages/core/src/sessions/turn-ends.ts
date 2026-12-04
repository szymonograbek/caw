import type { Session } from "@gloaming/caw-plugin-sdk/conversation";
import { SessionOwner } from "@gloaming/caw-plugin-sdk/conversation";
import type { TurnOutcome } from "@gloaming/caw-plugin-sdk/events";
import { CawEvent } from "@gloaming/caw-plugin-sdk/events";
import type { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { Context, Effect, Layer, Schema } from "effect";
import { TurnEndedData, turnEndedType } from "../events/core-event-kinds.ts";
import { EventBus } from "../events/event-bus.ts";
import { EventLog } from "../events/event-log.ts";

const encodeTurnEnded = Schema.encodeEffect(TurnEndedData);

/** The end of a Turn, of a Conversation's Session or a Background Turn's. */
export interface EndedTurn {
  readonly session: Session;
  /** The Agent the Session works for. */
  readonly agentId: AgentId;
  readonly outcome: TurnOutcome;
}

/** Announces that a Turn ended: logs `core.turn_ended`, then tells Plugins with `TurnEnded`. */
export class TurnEnds extends Context.Service<
  TurnEnds,
  { readonly announce: (turn: EndedTurn) => Effect.Effect<void> }
>()("@caw/core/TurnEnds") {
  static readonly layer = Layer.effect(
    TurnEnds,
    Effect.gen(function* () {
      const eventLog = yield* EventLog;
      const bus = yield* EventBus;

      return {
        announce: Effect.fn("TurnEnds.announce")(function* ({
          session,
          agentId,
          outcome,
        }: EndedTurn) {
          const data = yield* encodeTurnEnded({
            agentId,
            sessionId: session.id,
            conversationId: SessionOwner.match(session.owner, {
              Conversation: ({ conversationId }) => conversationId,
              Background: () => null,
            }),
            outcome,
            background: SessionOwner.guards.Background(session.owner),
          }).pipe(Effect.orDie);

          yield* eventLog.publish(turnEndedType, data, {});
          yield* bus.publish(CawEvent.TurnEnded({ sessionId: session.id, outcome }));
        }),
      };
    }),
  );
}
