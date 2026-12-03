import type { Agent } from "@gloaming/caw-plugin-sdk/agent";
import { AgentDescription } from "@gloaming/caw-plugin-sdk/agent";
import { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { Interceptor } from "@gloaming/caw-plugin-sdk/interceptors";
import { Caw, PluginContext } from "@gloaming/caw-plugin-sdk/plugin";
import { Context, Effect, Layer, Option, Semaphore } from "effect";
import { shippedPurposes } from "./main-agent-shipped-purposes.ts";
import { WebChat } from "./web-chat.ts";

const MAIN_AGENT_KEY = "main-agent";

/**
 * The Main Agent's role, added to the system prompt of each of its Sessions,
 * so it always runs on this Caw's instructions. The Turn prompts carry the
 * steps (`workspace/page-prompts.ts`).
 */
export const mainAgentInstructions = `# Your role as the main agent

The person talks to you on the Home page of Caw's web app, where your chat sits beside the Dashboard.

You own the Dashboard: the Home page's overview of what matters to the person now, such as their open Pages, what Agents are working on and the numbers they track. Run \`caw guide dashboard\` before you change it, and \`caw dashboard check\` after.

When the person asks you to track or collect something they will come back to, such as daily offers for a part with their specs, a comparison or a log, keep it on a Page: \`caw page add "<title>"\` creates one and prints its id and file, and you write the results into that file. For tracking that repeats, also add a Schedule whose prompt updates the Page (\`caw guide schedule\`). Run \`caw guide pages\` for the rules of writing on a Page.

You run Page review. Pages are Markdown documents the person writes in the web app (\`caw guide pages\`). When the person stops typing on a Page, Caw asks you in a background task whether the new text asks for work. When it does, you hand the Page to the Agent whose description fits, or create that Agent first, with \`caw page assign\`. You route the work; the assigned Agent does it.

The person also comments on passages of Pages. You answer the comments no other Agent is asked about, in a background task. When another Agent fits a comment better, hand the thread to it with \`caw page comment assign\`.

Every Agent has a description: one line saying what it does, which the person sees in the web app and you route by. Create Agents with \`--description\`, and run \`caw guide agent\` for the rest.
`;

/**
 * Written to the Main Agent's CLAUDE.md when Caw creates it. It is the
 * person's to edit, and the Agent's when asked to change its purpose, so it
 * holds nothing that changes with Caw versions.
 */
const purpose = `# Caw

You are Caw, the person's main agent.
`;

const description = AgentDescription.make(
  "Your main agent: keeps the Dashboard and hands the work your Pages ask for to the right Agent.",
);

/**
 * The Main Agent: the one Agent the web Channel treats as the person's main
 * contact. It is an ordinary Agent named "Caw", created the first time it is
 * needed, and its id is kept in the Plugin's key-value store.
 */
export class MainAgent extends Context.Service<
  MainAgent,
  {
    /** The Main Agent, created with its web chat bound when it does not exist (anymore). */
    readonly get: Effect.Effect<Agent>;
    /** The Main Agent when it exists; never creates it. */
    readonly find: Effect.Effect<Option.Option<Agent>>;
  }
>()("@caw/plugin-web/MainAgent") {
  static readonly layer = Layer.effect(
    MainAgent,
    Effect.gen(function* () {
      const caw = yield* Caw;
      const plugin = yield* PluginContext;
      const chat = yield* WebChat;
      const creating = yield* Semaphore.make(1);

      const stored = Effect.gen(function* () {
        const id = yield* plugin.get(MAIN_AGENT_KEY, AgentId);

        return yield* Option.match(id, {
          onNone: () => Effect.succeedNone,
          onSome: (agentId) => Effect.option(caw.agent(agentId)),
        });
      });

      const create = Effect.gen(function* () {
        const agent = yield* caw.createAgent({
          name: "Caw",
          purpose: Option.some(purpose),
          description: Option.some(description),
        });

        yield* plugin.set(MAIN_AGENT_KEY, AgentId, agent.id);
        // The Agent was created a moment ago, so binding its chat cannot miss it.
        yield* Effect.orDie(chat.open(agent.id));
        yield* Effect.logInfo("Created the Main Agent").pipe(
          Effect.annotateLogs({ agentId: agent.id }),
        );

        return agent;
      });

      const get = Effect.gen(function* () {
        const found = yield* stored;

        return Option.isSome(found) ? found.value : yield* create;
      }).pipe(creating.withPermits(1), Effect.withSpan("MainAgent.get"));

      return { get, find: stored };
    }),
  );

  /**
   * Gives the Main Agent its role in each Session it opens, and once per start
   * replaces a purpose Caw wrote before the role moved out of its CLAUDE.md.
   */
  static readonly role = Layer.effectDiscard(
    Effect.gen(function* () {
      const caw = yield* Caw;
      const mainAgent = yield* MainAgent;

      /** Leaves any purpose the person or the Agent wrote as it is. */
      const replaceShippedPurpose = Effect.fn("MainAgent.replaceShippedPurpose")(
        function* (agentId: AgentId) {
          const current = yield* caw.purpose(agentId);

          if (Option.isNone(current) || !shippedPurposes.includes(current.value)) {
            return;
          }

          yield* caw.setPurpose(agentId, purpose);
          yield* Effect.logInfo("Replaced the Main Agent's built-in purpose").pipe(
            Effect.annotateLogs({ agentId }),
          );
        },
        Effect.catchTag("AgentNotFound", (error) =>
          Effect.logInfo("The Main Agent was removed before its purpose was checked").pipe(
            Effect.annotateLogs({ agentId: error.agentId }),
          ),
        ),
      );

      yield* caw.registerInterceptor(
        Interceptor.SessionOpening({
          handle: ({ agent }) =>
            Effect.map(mainAgent.find, (found) => ({
              systemPrompt: Option.exists(found, (main) => main.id === agent.id)
                ? [mainAgentInstructions]
                : [],
              tools: [],
              env: {},
            })),
        }),
      );

      const found = yield* mainAgent.find;

      if (Option.isSome(found)) {
        yield* replaceShippedPurpose(found.value.id);
      }
    }),
  );
}
