import { fromDefinition } from "@caw/core/loaded-plugin";
import claude from "@caw/plugin-claude";
import dream from "@caw/plugin-dream";
import executor from "@caw/plugin-executor";
import memory from "@caw/plugin-memory";
import profiles from "@caw/plugin-profiles";
import scheduler from "@caw/plugin-scheduler";
import transcript from "@caw/plugin-transcript";
import triggers from "@caw/plugin-triggers";
import web from "@caw/plugin-web";

/**
 * The Plugins that ship with Caw, in their default Plugin order. Each is
 * enabled in a new home, except Executor, which needs the `executor` CLI installed.
 */
export const builtins = [
  fromDefinition(web),
  fromDefinition(claude),
  fromDefinition(memory),
  fromDefinition(transcript),
  fromDefinition(scheduler),
  fromDefinition(triggers),
  fromDefinition(executor, { enabledByDefault: false }),
  fromDefinition(profiles),
  fromDefinition(dream),
];
