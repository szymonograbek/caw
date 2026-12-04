import { describe, expect, it } from "@effect/vitest";
import { ConversationPlace } from "@gloaming/caw-plugin-sdk/channel";
import { PluginName } from "@gloaming/caw-plugin-sdk/ids";
import { definePlugin } from "@gloaming/caw-plugin-sdk/plugin";
import { Effect, Layer, Option, Ref, Schema } from "effect";
import { makeFakeChannel } from "../testing/fake-channel.ts";
import { makeFakeHarness } from "../testing/fake-harness.ts";
import {
  eventually,
  message,
  startPlugins,
  temporaryHome,
  testCoreLayer,
} from "../testing/test-daemon.ts";
import type { LoadedPlugin } from "./loaded-plugin.ts";
import { fromDefinition } from "./loaded-plugin.ts";
import { PluginHost } from "./plugin-host.ts";
import { Registry } from "./registry.ts";

const daemon = Layer.unwrap(Effect.map(temporaryHome, (home) => testCoreLayer(home)));

const fake = PluginName.make("fake");

/** A built-in that registers nothing. */
const idle = (name: string, options = { enabledByDefault: true }) =>
  fromDefinition(
    definePlugin({
      name: PluginName.make(name),
      settings: Schema.Struct({}),
      migrations: [],
      guide: [],
      events: [],
      skillDir: Option.none(),
      layer: () => Layer.empty,
    }),
    options,
  );

/** One daemon run on `home`: starts `builtins`, then runs `use` against its PluginHost. */
const daemonRun = <A>(
  home: string,
  builtins: ReadonlyArray<LoadedPlugin>,
  use: (host: PluginHost["Service"]) => Effect.Effect<A>,
) =>
  Effect.gen(function* () {
    const host = yield* PluginHost;

    yield* host.start(builtins);

    return yield* use(host);
  }).pipe(Effect.provide(testCoreLayer(home)), Effect.scoped);

const enabledFlags = (host: PluginHost["Service"]) =>
  Effect.map(host.list, (entries) => entries.map(({ row }) => [row.name, row.enabled]));

describe("PluginHost", () => {
  it.effect("removes a disabled Plugin's registrations and closes live Sessions", () =>
    Effect.gen(function* () {
      const channel = yield* makeFakeChannel;
      const harness = yield* makeFakeHarness;
      const host = yield* PluginHost;
      const registry = yield* Registry;

      yield* startPlugins(channel, harness);
      expect((yield* registry.all).map((entry) => entry._tag)).toEqual([
        "Harness",
        "Profiles",
        "Channel",
      ]);

      yield* channel.say(message("dm", "m1", "hi", ConversationPlace.Direct()));
      yield* eventually(Effect.map(Ref.get(channel.sent), (sent) => sent.length === 1));
      yield* host.disable(fake);

      const [session] = yield* Ref.get(harness.sessions);

      expect(yield* registry.all).toEqual([]);
      expect(yield* Ref.get(session?.closed ?? Ref.makeUnsafe(false))).toBe(true);
      expect((yield* host.list).map(({ row, state }) => [row.name, state._tag])).toEqual([
        ["fake", "Disabled"],
      ]);

      yield* host.enable(fake);
      expect(yield* registry.all).toHaveLength(3);
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );

  it.effect(
    "enables new built-ins by their default, keeps each choice across restarts, and forgets built-ins that no longer ship",
    () =>
      Effect.gen(function* () {
        const home = yield* temporaryHome;

        const first = yield* daemonRun(
          home,
          [idle("gone"), idle("kept"), idle("optional", { enabledByDefault: false })],
          (host) =>
            Effect.gen(function* () {
              const listed = yield* enabledFlags(host);

              yield* host.disable(PluginName.make("kept")).pipe(Effect.orDie);
              yield* host.enable(PluginName.make("optional")).pipe(Effect.orDie);

              return listed;
            }),
        );

        const second = yield* daemonRun(
          home,
          [idle("kept"), idle("optional", { enabledByDefault: false }), idle("new")],
          enabledFlags,
        );

        expect(first).toEqual([
          ["gone", true],
          ["kept", true],
          ["optional", false],
        ]);
        expect(second).toEqual([
          ["kept", false],
          ["optional", true],
          ["new", true],
        ]);
      }).pipe(Effect.scoped),
  );
});
