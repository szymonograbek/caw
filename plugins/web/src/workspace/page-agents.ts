import { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { PluginContext } from "@gloaming/caw-plugin-sdk/plugin";
import { Context, Effect, Layer } from "effect";
import type { Option } from "effect";
import type { PageId } from "./page.ts";

const keyOf = (id: PageId) => `page-agent:${id}`;

/**
 * Each Page's Agent: the last Agent that created the Page or was given work
 * on it. A comment nobody else is asked about goes to it. Kept in the
 * Plugin's key-value store, so it outlives a restart and a removed Page's
 * entry is never read again.
 */
export class PageAgents extends Context.Service<
  PageAgents,
  {
    readonly of: (id: PageId) => Effect.Effect<Option.Option<AgentId>>;
    readonly record: (id: PageId, agentId: AgentId) => Effect.Effect<void>;
  }
>()("@caw/plugin-web/PageAgents") {
  static readonly layer = Layer.effect(
    PageAgents,
    Effect.gen(function* () {
      const plugin = yield* PluginContext;

      return {
        of: (id: PageId) => plugin.get(keyOf(id), AgentId),
        record: (id: PageId, agentId: AgentId) => plugin.set(keyOf(id), AgentId, agentId),
      };
    }),
  );
}
