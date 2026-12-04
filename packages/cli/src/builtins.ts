import { fromDefinition } from "@caw/core/loaded-plugin";
import claude from "@caw/plugin-claude";
import discord from "@caw/plugin-discord";
import dream from "@caw/plugin-dream";
import executor from "@caw/plugin-executor";
import memory from "@caw/plugin-memory";
import profiles from "@caw/plugin-profiles";
import scheduler from "@caw/plugin-scheduler";
import transcript from "@caw/plugin-transcript";
import triggers from "@caw/plugin-triggers";
import web from "@caw/plugin-web";

/** The Plugins that ship with Caw, in their default Plugin order. */
export const builtins = [
  fromDefinition(discord),
  fromDefinition(claude),
  fromDefinition(memory),
  fromDefinition(transcript),
  fromDefinition(scheduler),
  fromDefinition(triggers),
  fromDefinition(executor),
  fromDefinition(profiles),
  fromDefinition(web),
  fromDefinition(dream),
];
