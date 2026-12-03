import * as NodePath from "node:path";
import { Agent } from "@gloaming/caw-plugin-sdk/agent";
import type { AgentDescription } from "@gloaming/caw-plugin-sdk/agent";
import type { Conversation } from "@gloaming/caw-plugin-sdk/conversation";
import { CawEvent } from "@gloaming/caw-plugin-sdk/events";
import type {
  AgentId,
  ChannelName,
  ExternalConversationId,
  ProfileName,
} from "@gloaming/caw-plugin-sdk/ids";
import { AgentNotFound } from "@gloaming/caw-plugin-sdk/plugin";
import { Context, Effect, Layer, Option } from "effect";
import { EventBus } from "../events/event-bus.ts";
import { CawHome } from "../home/caw-home.ts";
import type { HostFileError } from "../home/host-files.ts";
import { HostFiles } from "../home/host-files.ts";
import { ConversationPlaces } from "../routing/conversation-places.ts";
import { SessionPool } from "../sessions/session-pool.ts";
import { Agents } from "../store/agents.ts";
import { Conversations } from "../store/conversations.ts";
import { newAgentId } from "../store/new-ids.ts";
import { Sessions } from "../store/sessions.ts";

export interface AgentDraft {
  readonly name: Agent["name"];
  /** Written to the Workspace's `CLAUDE.md`. */
  readonly purpose: Option.Option<string>;
  readonly description: Option.Option<AgentDescription>;
  /** `None` means the `default` profile. */
  readonly profile: Option.Option<ProfileName>;
}

/**
 * Creates Agents and binds Conversations to them: what `caw agent add`,
 * `caw conversation set --agent` and Channels creating Agents share.
 */
export class AgentControl extends Context.Service<
  AgentControl,
  {
    readonly find: (id: AgentId) => Effect.Effect<Agent, AgentNotFound>;
    /** Adds the Agent and announces it, then writes its purpose, if any. */
    readonly create: (draft: AgentDraft) => Effect.Effect<Agent, HostFileError>;
    /** The Workspace's `CLAUDE.md`; `None` when there is none. */
    readonly purpose: (
      id: AgentId,
    ) => Effect.Effect<Option.Option<string>, AgentNotFound | HostFileError>;
    /** Replaces the Workspace's `CLAUDE.md` in one rename, ending it with a newline. */
    readonly setPurpose: (
      id: AgentId,
      purpose: string,
    ) => Effect.Effect<void, AgentNotFound | HostFileError>;
    /**
     * Binds the top-level Conversation `root` and its threads to the Agent.
     * A Session's Workspace and Memory belong to the Agent it opened under, so
     * their Sessions close; each Conversation's next message starts a new one.
     */
    readonly rebind: (root: Conversation, agentId: AgentId) => Effect.Effect<Agent, AgentNotFound>;
    /** Finds or creates the inline Conversation at a Direct place and binds it to the Agent. */
    readonly bindDirect: (
      channel: ChannelName,
      externalId: ExternalConversationId,
      agentId: AgentId,
    ) => Effect.Effect<Conversation, AgentNotFound>;
  }
>()("@caw/core/AgentControl") {
  static readonly layer = Layer.effect(
    AgentControl,
    Effect.gen(function* () {
      const agents = yield* Agents;
      const conversations = yield* Conversations;
      const sessions = yield* Sessions;
      const places = yield* ConversationPlaces;
      const pool = yield* SessionPool;
      const bus = yield* EventBus;
      const home = yield* CawHome;
      const files = yield* HostFiles;

      const find = Effect.fn("AgentControl.find")(function* (id: AgentId) {
        const found = yield* agents.get(id);

        if (Option.isNone(found)) {
          return yield* new AgentNotFound({ agentId: id });
        }

        return found.value;
      });

      const purposeFile = (agent: AgentId) => NodePath.join(home.workspace(agent), "CLAUDE.md");

      /** The purpose is the Workspace's `CLAUDE.md`, replaced in one rename. */
      const writePurpose = Effect.fn("AgentControl.writePurpose")(function* (
        agent: AgentId,
        purpose: string,
      ) {
        const workspace = home.workspace(agent);
        const file = purposeFile(agent);
        const staged = `${file}.tmp`;

        yield* files.ensureDirectory(workspace);
        yield* files.writeText(staged, purpose.endsWith("\n") ? purpose : `${purpose}\n`);
        yield* files.rename(staged, file);
      });

      const create = Effect.fn("AgentControl.create")(function* (draft: AgentDraft) {
        const agent = new Agent({
          id: yield* newAgentId,
          name: draft.name,
          description: draft.description,
          profile: draft.profile,
        });

        yield* agents.insert(agent);
        yield* bus.publish(CawEvent.AgentCreated({ agent }));

        if (Option.isSome(draft.purpose)) {
          yield* writePurpose(agent.id, draft.purpose.value);
        }

        return agent;
      });

      const purpose = Effect.fn("AgentControl.purpose")(function* (id: AgentId) {
        yield* find(id);

        return yield* files.readText(purposeFile(id));
      });

      const setPurpose = Effect.fn("AgentControl.setPurpose")(function* (
        id: AgentId,
        text: string,
      ) {
        yield* find(id);
        yield* writePurpose(id, text);
      });

      const rebind = Effect.fn("AgentControl.rebind")(function* (
        root: Conversation,
        agentId: AgentId,
      ) {
        const agent = yield* find(agentId);

        yield* conversations.bindAgent(root.id, agentId);

        for (const conversation of yield* conversations.withThreads(root.id)) {
          const current = yield* sessions.current(conversation.id);

          if (Option.isSome(current)) {
            yield* pool.close(current.value.session.id, "reset");
          }
        }

        return agent;
      });

      const bindDirect = Effect.fn("AgentControl.bindDirect")(function* (
        channel: ChannelName,
        externalId: ExternalConversationId,
        agentId: AgentId,
      ) {
        yield* find(agentId);

        const conversation = yield* places.resolveDirect(channel, externalId, agentId);

        if (conversation.agentId === agentId) {
          return conversation;
        }

        const root = yield* places.root(conversation);

        yield* rebind(root, agentId);

        return yield* places.resolveDirect(channel, externalId, agentId);
      });

      return { find, create, purpose, setPurpose, rebind, bindDirect };
    }),
  );
}
