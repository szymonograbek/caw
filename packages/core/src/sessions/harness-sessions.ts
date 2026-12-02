import type { Agent } from "@gloaming/caw-plugin-sdk/agent";
import type { Session } from "@gloaming/caw-plugin-sdk/conversation";
import { SessionOwner } from "@gloaming/caw-plugin-sdk/conversation";
import { CawEvent } from "@gloaming/caw-plugin-sdk/events";
import type { LiveSession, SessionNotFound, SessionStart } from "@gloaming/caw-plugin-sdk/harness";
import { HarnessError } from "@gloaming/caw-plugin-sdk/harness";
import type { Profile } from "@gloaming/caw-plugin-sdk/profile";
import type { Scope } from "effect";
import { Context, Effect, Layer, Option } from "effect";
import { EventBus } from "../events/event-bus.ts";
import { CawHome } from "../home/caw-home.ts";
import { DaemonEnvironment } from "../home/daemon-environment.ts";
import { HostFiles } from "../home/host-files.ts";
import { InterceptorChains } from "../plugins/interceptor-chains.ts";
import { Registration, Registry } from "../plugins/registry.ts";

/** What opening the Harness session behind a Session needs. */
export interface SessionOpening {
  readonly agent: Agent;
  readonly session: Session;
  readonly profile: Profile;
  readonly start: SessionStart;
  /** Caw's own part of the system prompt, ahead of the Plugins'. */
  readonly cawPrompt: string;
}

/** Only the Session's owner decides whether the agent sees a Conversation id. */
const ownerVariables = new Set(["CAW_AGENT_ID", "CAW_CONVERSATION_ID", "CAW_SESSION_ID"]);

/**
 * Opens Harness sessions the way every Session needs: in the Agent's
 * Workspace, on its profile's Harness, with the enabled Plugins' prompt,
 * tools and env, Caw's skills and the `caw` shim on `PATH`.
 */
export class HarnessSessions extends Context.Service<
  HarnessSessions,
  {
    /** Opens it for the calling scope and announces `SessionOpened`. */
    readonly open: (
      opening: SessionOpening,
    ) => Effect.Effect<LiveSession, HarnessError | SessionNotFound, Scope.Scope>;
  }
>()("@caw/core/HarnessSessions") {
  static readonly layer = Layer.effect(
    HarnessSessions,
    Effect.gen(function* () {
      const registry = yield* Registry;
      const chains = yield* InterceptorChains;
      const bus = yield* EventBus;
      const home = yield* CawHome;
      const files = yield* HostFiles;
      const environment = yield* DaemonEnvironment;

      const open = Effect.fn("HarnessSessions.open")(function* (opening: SessionOpening) {
        const { agent, session, profile, start } = opening;
        const harness = yield* registry.harness(Option.some(profile.harness));

        if (Option.isNone(harness)) {
          return yield* new HarnessError({
            harness: profile.harness,
            message: `No Harness named ${profile.harness} is registered.`,
            cause: undefined,
          });
        }

        const setup = yield* chains.sessionOpening({ agent, session, profile });
        const registrations = yield* registry.all;
        const cwd = Option.getOrElse(profile.cwd, () => home.workspace(agent.id));

        yield* files.ensureDirectory(cwd).pipe(Effect.orDie);

        const inherited = Object.fromEntries(
          Object.entries({ ...environment.vars, ...profile.env, ...setup.env }).filter(
            ([name]) => !ownerVariables.has(name),
          ),
        );

        const live = yield* harness.value.open({
          start,
          owner: session.owner,
          agentId: agent.id,
          sessionId: session.id,
          profile,
          cwd,
          env: {
            ...inherited,
            // The agent runs `caw` through the shim the daemon wrote.
            PATH: [home.binDir, ...Option.toArray(Option.fromNullishOr(inherited["PATH"]))].join(
              ":",
            ),
            CAW_AGENT_ID: agent.id,
            CAW_SESSION_ID: session.id,
            ...SessionOwner.match(session.owner, {
              Conversation: ({ conversationId }) => ({ CAW_CONVERSATION_ID: conversationId }),
              Background: () => ({}),
            }),
          },
          systemPrompt: [opening.cawPrompt, ...setup.systemPrompt],
          tools: setup.tools,
          skillDirs: [
            home.skillDir,
            ...registrations.flatMap((entry) =>
              Registration.$is("SkillDir")(entry) ? [entry.path] : [],
            ),
          ],
          interceptToolCall: chains.toolCall,
        });

        yield* bus.publish(CawEvent.SessionOpened({ session, start }));

        return live;
      });

      return { open };
    }),
  );
}
