import type { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { Caw } from "@gloaming/caw-plugin-sdk/plugin";
import type { Duration } from "effect";
import { Effect, Schedule } from "effect";
import { Dreamer } from "./dreamer.ts";

/**
 * How often the schedule looks for due Dreams. Checking hourly, rather than
 * once per `every`, keeps Dreams coming when the daemon restarts more often.
 */
const checkEvery = "1 hour";

/**
 * Until the calling scope closes, runs a Dream for each Agent that is due,
 * one after another, every hour. An Agent already dreaming is
 * skipped; a failed Dream is logged and tried again at a later check.
 */
export const scheduleDreams = (every: Duration.Duration) =>
  Effect.gen(function* () {
    const caw = yield* Caw;
    const dreamer = yield* Dreamer;

    const dreamIfDue = (agentId: AgentId) =>
      Effect.gen(function* () {
        if (!(yield* dreamer.isDue(agentId, every))) {
          return;
        }

        yield* dreamer.dream(agentId).pipe(
          Effect.flatMap((summary) => Effect.logInfo("Dream finished", summary)),
          Effect.catchTags({
            AlreadyDreaming: () => Effect.logInfo("Skipped a Dream: one is running"),
            HarnessError: (error) => Effect.logError("Dream failed", error.message),
            AgentNotFound: () => Effect.logWarning("Skipped a Dream: the Agent is gone"),
          }),
        );
      }).pipe(Effect.annotateLogs({ agentId }));

    const check = Effect.flatMap(caw.agents, (agents) =>
      Effect.forEach(agents, (agent) => dreamIfDue(agent.id), { discard: true }),
    );

    yield* Effect.forkScoped(Effect.schedule(check, Schedule.spaced(checkEvery)));
  });
