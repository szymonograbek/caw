import { Effect, Layer } from "effect";
import { AgentControl } from "./agents/agent-control.ts";
import { EventBus } from "./events/event-bus.ts";
import { EventLog } from "./events/event-log.ts";
import { HostFiles } from "./home/host-files.ts";
import { CawHome } from "./home/caw-home.ts";
import { InterceptorChains } from "./plugins/interceptor-chains.ts";
import { PluginHost } from "./plugins/plugin-host.ts";
import { PluginInstaller } from "./plugins/plugin-installer.ts";
import { PluginScopes } from "./plugins/plugin-scopes.ts";
import { Registry } from "./plugins/registry.ts";
import { Attachments } from "./routing/attachments.ts";
import { ConversationPlaces } from "./routing/conversation-places.ts";
import { Router } from "./routing/router.ts";
import { SessionRouting } from "./routing/session-routing.ts";
import { Answers } from "./sessions/answers.ts";
import { BackgroundTurns } from "./sessions/background-turns.ts";
import { HarnessSessions } from "./sessions/harness-sessions.ts";
import { SessionLinks } from "./sessions/session-link-live.ts";
import { SessionPool } from "./sessions/session-pool.ts";
import { TurnEnds } from "./sessions/turn-ends.ts";
import { SessionRecovery } from "./sessions/session-recovery.ts";
import { Agents } from "./store/agents.ts";
import { Conversations } from "./store/conversations.ts";
import { LoggedEvents } from "./store/logged-events.ts";
import { storeLayer } from "./store/database.ts";
import { MessageMap } from "./store/message-map.ts";
import { PluginKv } from "./store/plugin-kv.ts";
import { PluginRows } from "./store/plugin-rows.ts";
import { Sessions } from "./store/sessions.ts";

const database = Layer.unwrap(
  Effect.gen(function* () {
    const home = yield* CawHome;
    const files = yield* HostFiles;

    yield* files.ensureDirectory(home.root).pipe(Effect.orDie);

    return storeLayer(home.database);
  }),
);

const repositories = Layer.mergeAll(
  Agents.layer,
  Conversations.layer,
  Sessions.layer,
  MessageMap.layer,
  PluginRows.layer,
  PluginKv.layer,
  LoggedEvents.layer,
);

const registrations = InterceptorChains.layer.pipe(Layer.provideMerge(Registry.layer));

const eventLog = TurnEnds.layer.pipe(Layer.provideMerge(EventLog.layer));

const foundation = eventLog.pipe(
  Layer.provideMerge(
    Layer.mergeAll(repositories.pipe(Layer.provideMerge(database)), registrations, EventBus.layer),
  ),
);

const sessionWork = Layer.mergeAll(SessionLinks.layer, SessionRecovery.layer).pipe(
  Layer.provideMerge(HarnessSessions.layer),
);

const sessions = SessionPool.layer.pipe(Layer.provideMerge(sessionWork));

const routing = Layer.mergeAll(
  Router.layer,
  AgentControl.layer,
  BackgroundTurns.layer,
  Answers.layer,
).pipe(
  Layer.provideMerge(
    Layer.mergeAll(ConversationPlaces.layer, Attachments.layer, SessionRouting.layer),
  ),
);

const plugins = PluginHost.layer.pipe(
  Layer.provideMerge(Layer.mergeAll(PluginScopes.layer, PluginInstaller.layer)),
);

/**
 * Every core service over one `CawHome`: store, Plugin host, routing and the
 * live-Session pool. Logging, RPC and the process environment come from the
 * entry point.
 */
export const coreLayer = plugins.pipe(
  Layer.provideMerge(
    routing.pipe(Layer.provideMerge(sessions.pipe(Layer.provideMerge(foundation)))),
  ),
);
