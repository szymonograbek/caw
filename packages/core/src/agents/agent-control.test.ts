import * as Fs from "node:fs/promises";
import * as NodePath from "node:path";
import { describe, expect, it } from "@effect/vitest";
import { ConversationPlace } from "@gloaming/caw-plugin-sdk/channel";
import { AgentId, ChannelName, ExternalConversationId } from "@gloaming/caw-plugin-sdk/ids";
import { Effect, Exit, Layer, Option, Ref } from "effect";
import { CawHome } from "../home/caw-home.ts";
import { ConversationPlaces } from "../routing/conversation-places.ts";
import { Agents } from "../store/agents.ts";
import { makeFakeChannel } from "../testing/fake-channel.ts";
import { makeFakeHarness } from "../testing/fake-harness.ts";
import {
  eventually,
  message,
  startPlugins,
  temporaryHome,
  testCoreLayer,
} from "../testing/test-daemon.ts";
import { AgentControl } from "./agent-control.ts";

const daemon = Layer.unwrap(Effect.map(temporaryHome, (home) => testCoreLayer(home)));

const fake = ChannelName.make("fake");

const draft = (name: string, purpose: Option.Option<string>) => ({
  name,
  purpose,
  description: Option.none(),
  profile: Option.none(),
});

describe("AgentControl", () => {
  it.effect("creates an Agent whose purpose is its Workspace's CLAUDE.md", () =>
    Effect.gen(function* () {
      const control = yield* AgentControl;
      const home = yield* CawHome;

      const agent = yield* control.create(draft("Research", Option.some("Find papers.")));

      const purpose = yield* Effect.promise(() =>
        Fs.readFile(NodePath.join(home.workspace(agent.id), "CLAUDE.md"), "utf8"),
      );

      expect(purpose).toBe("Find papers.\n");
      expect(yield* Agents.use((agents) => agents.list)).toEqual([agent]);
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );

  it.effect("binds a new Direct place to the Agent without creating another", () =>
    Effect.gen(function* () {
      const control = yield* AgentControl;
      const agent = yield* control.create(draft("Chat", Option.none()));

      const first = yield* control.bindDirect(fake, ExternalConversationId.make("a"), agent.id);
      const again = yield* control.bindDirect(fake, ExternalConversationId.make("a"), agent.id);

      expect(first.agentId).toBe(agent.id);
      expect(first.replyMode).toBe("inline");
      expect(again.id).toBe(first.id);
      expect(yield* Agents.use((agents) => agents.list)).toEqual([agent]);
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );

  it.effect("rebinding a Conversation closes its Session", () =>
    Effect.gen(function* () {
      const channel = yield* makeFakeChannel;
      const harness = yield* makeFakeHarness;
      const control = yield* AgentControl;

      yield* startPlugins(channel, harness);
      yield* channel.say(message("dm", "m1", "hi", ConversationPlace.Direct()));
      yield* eventually(Effect.map(Ref.get(channel.sent), (sent) => sent.length === 1));

      const other = yield* control.create(draft("Other", Option.none()));
      const rebound = yield* control.bindDirect(fake, ExternalConversationId.make("dm"), other.id);

      const stored = yield* ConversationPlaces.use((places) =>
        places.resolve(fake, ExternalConversationId.make("dm"), ConversationPlace.Direct()),
      );

      expect(rebound.agentId).toBe(other.id);
      expect(stored.agentId).toBe(other.id);
      yield* eventually(
        Effect.flatMap(Ref.get(harness.sessions), (sessions) =>
          Effect.map(
            Effect.forEach(sessions, (session) => Ref.get(session.closed)),
            (closed) => closed.length === 1 && closed.every(Boolean),
          ),
        ),
      );
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );

  it.effect("fails with AgentNotFound for an unknown Agent", () =>
    Effect.gen(function* () {
      const control = yield* AgentControl;

      const bound = yield* control
        .bindDirect(fake, ExternalConversationId.make("a"), AgentId.make("missing"))
        .pipe(Effect.exit);

      expect(Exit.isFailure(bound)).toBe(true);
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );
});
