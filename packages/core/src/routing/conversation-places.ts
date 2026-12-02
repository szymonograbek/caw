import { Agent } from "@gloaming/caw-plugin-sdk/agent";
import type { ConversationPlace } from "@gloaming/caw-plugin-sdk/channel";
import type { ReplyMode } from "@gloaming/caw-plugin-sdk/conversation";
import { Conversation } from "@gloaming/caw-plugin-sdk/conversation";
import { CawEvent } from "@gloaming/caw-plugin-sdk/events";
import type {
  AgentId,
  ChannelName,
  ConversationId,
  ExternalConversationId,
} from "@gloaming/caw-plugin-sdk/ids";
import { Context, Data, Effect, Layer, Match, Option } from "effect";
import { EventBus } from "../events/event-bus.ts";
import { Agents } from "../store/agents.ts";
import { Conversations } from "../store/conversations.ts";
import { newAgentId, newConversationId } from "../store/new-ids.ts";

/**
 * Where a new Conversation sits: top-level with an Agent of its own,
 * top-level and inline bound to an existing Agent, or a thread under `parent`.
 */
type Placement = Data.TaggedEnum<{
  TopLevel: { readonly replyMode: ReplyMode };
  BoundDirect: { readonly agentId: AgentId };
  Thread: { readonly parent: Conversation };
}>;

const Placement = Data.taggedEnum<Placement>();

/** The fields a new Conversation takes from its placement. */
interface Binding {
  readonly parentId: Option.Option<ConversationId>;
  readonly agentId: AgentId;
  readonly replyMode: ReplyMode;
}

/** Finds or creates the Conversation behind a Channel place. */
export class ConversationPlaces extends Context.Service<
  ConversationPlaces,
  {
    /**
     * DMs are always `inline`, Rooms start `threaded`, threads belong to their
     * parent Room. A new top-level Conversation gets an Agent of its own; a
     * thread is bound to its parent's.
     */
    readonly resolve: (
      channel: ChannelName,
      externalId: ExternalConversationId,
      place: ConversationPlace,
    ) => Effect.Effect<Conversation>;
    /**
     * Like `resolve` for a Direct place, except that a new Conversation is
     * bound to `agentId` instead of an Agent of its own. An existing one keeps
     * its binding.
     */
    readonly resolveDirect: (
      channel: ChannelName,
      externalId: ExternalConversationId,
      agentId: AgentId,
    ) => Effect.Effect<Conversation>;
    /** The top-level Conversation, whose Reply mode its threads follow. */
    readonly root: (conversation: Conversation) => Effect.Effect<Conversation>;
  }
>()("@caw/core/ConversationPlaces") {
  static readonly layer = Layer.effect(
    ConversationPlaces,
    Effect.gen(function* () {
      const conversations = yield* Conversations;
      const agents = yield* Agents;
      const bus = yield* EventBus;

      const createAgent = Effect.fn("ConversationPlaces.createAgent")(function* (
        channel: ChannelName,
        externalId: ExternalConversationId,
      ) {
        const agent = new Agent({
          id: yield* newAgentId,
          name: `${channel} ${externalId}`,
          description: Option.none(),
          profile: Option.none(),
        });

        yield* agents.insert(agent);
        yield* bus.publish(CawEvent.AgentCreated({ agent }));

        return agent.id;
      });

      const findOrCreate = Effect.fn("ConversationPlaces.findOrCreate")(function* (
        channel: ChannelName,
        externalId: ExternalConversationId,
        placement: Placement,
      ) {
        const existing = yield* conversations.find(channel, externalId);

        if (Option.isSome(existing)) {
          return existing.value;
        }

        const binding = yield* Match.valueTags(placement, {
          TopLevel: ({ replyMode }) =>
            Effect.map(createAgent(channel, externalId), (agentId): Binding => ({
              parentId: Option.none(),
              agentId,
              replyMode,
            })),
          BoundDirect: ({ agentId }) =>
            Effect.succeed<Binding>({ parentId: Option.none(), agentId, replyMode: "inline" }),
          Thread: ({ parent }) =>
            Effect.succeed<Binding>({
              parentId: Option.some(parent.id),
              agentId: parent.agentId,
              replyMode: "inline",
            }),
        });

        const conversation = new Conversation({
          id: yield* newConversationId,
          channel,
          externalId,
          ...binding,
        });

        yield* conversations.insert(conversation);
        yield* bus.publish(CawEvent.ConversationCreated({ conversation }));

        return conversation;
      });

      const resolve = (
        channel: ChannelName,
        externalId: ExternalConversationId,
        place: ConversationPlace,
      ): Effect.Effect<Conversation> =>
        Match.valueTags(place, {
          Direct: () =>
            findOrCreate(channel, externalId, Placement.TopLevel({ replyMode: "inline" })),
          Room: () =>
            findOrCreate(channel, externalId, Placement.TopLevel({ replyMode: "threaded" })),
          Thread: ({ parent }) =>
            Effect.flatMap(
              findOrCreate(channel, parent, Placement.TopLevel({ replyMode: "threaded" })),
              (room) => findOrCreate(channel, externalId, Placement.Thread({ parent: room })),
            ),
        });

      const root = (conversation: Conversation): Effect.Effect<Conversation> =>
        Option.match(conversation.parentId, {
          onNone: () => Effect.succeed(conversation),
          onSome: (parentId) =>
            Effect.flatMap(conversations.get(parentId), (parent) =>
              Option.match(parent, {
                onNone: () => Effect.die(`Conversation ${conversation.id} lost its parent`),
                onSome: root,
              }),
            ),
        });

      const resolveDirect = (
        channel: ChannelName,
        externalId: ExternalConversationId,
        agentId: AgentId,
      ): Effect.Effect<Conversation> =>
        findOrCreate(channel, externalId, Placement.BoundDirect({ agentId }));

      return { resolve, resolveDirect, root };
    }),
  );
}
