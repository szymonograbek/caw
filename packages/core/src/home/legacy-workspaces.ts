import * as NodePath from "node:path";
import { Effect } from "effect";
import { Agents } from "../store/agents.ts";
import { CawHome } from "./caw-home.ts";
import { HostFiles } from "./host-files.ts";

/**
 * Moves each Agent's Workspace from `conversations/<id>/`, where it lived
 * while top-level Conversations owned it, to `agents/<id>/`. Migration
 * `2_agents` gave those Agents their Conversation's id. Each move is one
 * rename, done only when the source exists and the target does not, so a
 * second run or a run after a crash ends in the same state and never
 * overwrites anything.
 */
export const moveLegacyWorkspaces = Effect.fn("moveLegacyWorkspaces")(function* () {
  const home = yield* CawHome;
  const files = yield* HostFiles;
  const agents = yield* Agents;

  for (const agent of yield* agents.list) {
    const from = NodePath.join(home.root, "conversations", agent.id);
    const to = home.workspace(agent.id);

    if ((yield* files.exists(from)) && !(yield* files.exists(to))) {
      yield* files.ensureDirectory(NodePath.dirname(to));
      yield* files.rename(from, to);
      yield* Effect.logInfo("Moved a Workspace to its Agent").pipe(
        Effect.annotateLogs({ agentId: agent.id }),
      );
    }
  }
});
