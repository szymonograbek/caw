import * as NodePath from "node:path";
import { describe, expect, it } from "@effect/vitest";
import { EventName, EventSeq, EventType } from "@gloaming/caw-plugin-sdk/event-log";
import { PluginName } from "@gloaming/caw-plugin-sdk/ids";
import { Caw, PluginContext } from "@gloaming/caw-plugin-sdk/plugin";
import { Context, Duration, Effect, Fiber, Layer, Option, Schema, Stream } from "effect";
import { TestClock } from "effect/testing";
import { PluginScopes } from "../plugins/plugin-scopes.ts";
import { storeLayer } from "../store/database.ts";
import { LoggedEvents } from "../store/logged-events.ts";
import { temporaryHome, testCoreLayer } from "../testing/test-daemon.ts";
import { EventLog } from "./event-log.ts";

/** The Event log alone, over a fresh database. */
const eventLogLayer = Layer.unwrap(
  Effect.map(temporaryHome, (home) => {
    const table = LoggedEvents.layer.pipe(Layer.provide(storeLayer(NodePath.join(home, "caw.db"))));

    return EventLog.layer.pipe(Layer.provideMerge(table));
  }),
);

const daemon = Layer.unwrap(Effect.map(temporaryHome, (home) => testCoreLayer(home)));

const ping = EventType.make("custom.ping");

const publishPings = (from: number, count: number) =>
  Effect.forEach(
    Array.from({ length: count }, (_, index) => from + index),
    (n) => EventLog.use((log) => log.publish(ping, { n }, {})),
    { discard: true },
  );

/** What a Plugin sees: its `Caw` and `PluginContext`. */
const pluginServices = (name: string) =>
  PluginScopes.use((scopes) => {
    const services = scopes.servicesFor(PluginName.make(name));

    return Effect.succeed({
      caw: Context.get(services, Caw),
      context: Context.get(services, PluginContext),
    });
  });

describe("EventLog", () => {
  it.effect("logs a Plugin's Events under its name and drops a repeated key", () =>
    Effect.gen(function* () {
      const { caw, context } = yield* pluginServices("mail");
      const received = EventName.make("received");

      expect(yield* caw.eventLog.latest).toBe(0);

      const first = yield* context.publishEvent(received, { id: "m1" }, { key: "me:m1" });
      const repeated = yield* context.publishEvent(received, { id: "m1 again" }, { key: "me:m1" });
      const other = yield* context.publishEvent(received, { id: "m2" }, { key: "me:m2" });
      const unkeyed = yield* context.publishEvent(received, { id: "m3" });
      const unkeyedAgain = yield* context.publishEvent(received, { id: "m3" });

      const logged = [first, other, unkeyed, unkeyedAgain].flatMap(Option.toArray);
      const seqs = logged.map((event) => event.seq);

      expect(repeated).toEqual(Option.none());
      expect(logged.map((event) => [event.type, event.data])).toEqual([
        ["mail.received", { id: "m1" }],
        ["mail.received", { id: "m2" }],
        ["mail.received", { id: "m3" }],
        ["mail.received", { id: "m3" }],
      ]);
      // Seqs grow but may skip: a dropped repeat can use up a number.
      expect(seqs).toEqual(seqs.toSorted((a, b) => a - b));
      expect(new Set(seqs).size).toBe(4);
      expect(yield* caw.eventLog.latest).toBe(seqs[3]);
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );

  it.effect("replays the Events after a seq, then follows new ones", () =>
    Effect.gen(function* () {
      const log = yield* EventLog;

      yield* publishPings(1, 3);

      const reader = yield* log.after(EventSeq.make(1)).pipe(
        Stream.take(4),
        Stream.map((event) => [event.seq, event.data]),
        Stream.runCollect,
        Effect.forkChild({ startImmediately: true }),
      );

      yield* publishPings(4, 2);

      expect(yield* Fiber.join(reader)).toEqual([
        [2, { n: 2 }],
        [3, { n: 3 }],
        [4, { n: 4 }],
        [5, { n: 5 }],
      ]);
      expect(yield* log.latest).toBe(5);
    }).pipe(Effect.provide(eventLogLayer), Effect.scoped),
  );

  it.effect.prop(
    "a reader gets every Event once and in order, also those logged while it replays",
    {
      before: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 230 })),
      during: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 40 })),
    },
    ({ before, during }) =>
      Effect.gen(function* () {
        const log = yield* EventLog;

        yield* publishPings(1, before);

        const [seen] = yield* Effect.all(
          [
            log.after(0).pipe(
              Stream.take(before + during),
              Stream.map((event) => event.seq),
              Stream.runCollect,
            ),
            publishPings(before + 1, during),
          ],
          { concurrency: "unbounded" },
        );

        // Unkeyed Events get consecutive seqs, so 1..n in order means none skipped or repeated.
        return seen.length === before + during && seen.every((seq, index) => seq === index + 1);
      }).pipe(Effect.provide(eventLogLayer), Effect.scoped),
    { arbitrary: { runs: 12, seed: 7 } },
  );

  it.effect("deletes Events older than 30 days once a day, keeping newer ones", () =>
    Effect.gen(function* () {
      const log = yield* EventLog;

      yield* publishPings(1, 1);
      yield* TestClock.adjust(Duration.days(20));
      yield* publishPings(2, 1);
      yield* TestClock.adjust(Duration.days(11));

      const left = yield* log.newest({ type: Option.none(), limit: 10 });

      expect(left.map((event) => event.data)).toEqual([{ n: 2 }]);
    }).pipe(Effect.provide(eventLogLayer), Effect.scoped),
  );

  it.effect("lists the newest Events first, of one type when asked", () =>
    Effect.gen(function* () {
      const log = yield* EventLog;

      yield* publishPings(1, 3);
      yield* log.publish(EventType.make("core.turn_ended"), { outcome: "completed" }, {});

      const pings = yield* log.newest({ type: Option.some(ping), limit: 2 });
      const all = yield* log.newest({ type: Option.none(), limit: 10 });

      expect(pings.map((event) => event.seq)).toEqual([3, 2]);
      expect(all.map((event) => event.type)).toEqual([
        "core.turn_ended",
        "custom.ping",
        "custom.ping",
        "custom.ping",
      ]);
    }).pipe(Effect.provide(eventLogLayer), Effect.scoped),
  );
});
