import { describe, expect, it } from "@effect/vitest";
import { Effect, Fiber, Ref } from "effect";
import { TestClock } from "effect/testing";
import {
  ada,
  bob,
  inRoomOf,
  outside,
  said,
  setTime,
  settle,
  startPlugin,
} from "./testing/dream-plugin-fixture.ts";

describe("dream", () => {
  it.effect("dreams on schedule only for Agents with activity since their last Dream", () =>
    Effect.gen(function* () {
      yield* setTime("2026-11-20T08:00:00Z");

      const { publish, turns, turnsRequested, statusShows, answer } = yield* startPlugin();

      yield* publish(said(ada, "My favorite color is blue"));
      yield* statusShows(ada, /last activity 2026-11-20T08:00:00\.000Z/);
      yield* TestClock.adjust("1 hour");

      const [first] = yield* turnsRequested(1);

      expect(first?.agentId).toBe(ada.id);
      yield* answer("Saved the color.");
      yield* statusShows(ada, /last dream 2026-11-20T09:00:00\.000Z/);

      // Nothing new was said: no Dream, however long it waits.
      yield* TestClock.adjust("48 hours");
      yield* settle;
      expect(yield* Ref.get(turns)).toHaveLength(1);

      // New activity waits until 24 hours after the last Dream began.
      yield* publish(said(ada, "It is green now"));
      yield* statusShows(ada, /last activity 2026-11-22T09:00:00\.000Z/);
      yield* TestClock.adjust("1 hour");

      const [, second] = yield* turnsRequested(2);

      expect(second?.agentId).toBe(ada.id);
      expect(yield* Ref.get(turns)).toHaveLength(2);
      yield* statusShows(bob, /last dream never {2}last activity none$/);
    }),
  );

  it.effect("waits everyHours between an Agent's Dreams and stops when disabled", () =>
    Effect.gen(function* () {
      yield* setTime("2026-11-20T08:00:00Z");

      const scheduled = yield* startPlugin({ everyHours: 6 });

      yield* scheduled.publish(said(ada, "one"));
      yield* scheduled.statusShows(ada, /last activity/);
      yield* TestClock.adjust("1 hour");
      yield* scheduled.turnsRequested(1);
      yield* scheduled.answer("ok");
      yield* scheduled.statusShows(ada, /last dream 2026-11-20T09:00:00\.000Z/);
      yield* TestClock.adjust("1 minute");
      yield* scheduled.publish(said(ada, "two"));
      yield* scheduled.statusShows(ada, /last activity 2026-11-20T09:01:00\.000Z/);
      // The check at 14:00 is 5 hours after the Dream: too soon.
      yield* TestClock.adjust("5 hours");
      yield* settle;
      expect(yield* Ref.get(scheduled.turns)).toHaveLength(1);
      yield* TestClock.adjust("1 hour");
      yield* scheduled.turnsRequested(2);

      const disabled = yield* startPlugin({ enabled: false });

      yield* disabled.publish(said(bob, "hello"));
      yield* disabled.statusShows(bob, /last activity/);
      yield* TestClock.adjust("48 hours");
      yield* settle;
      expect(yield* Ref.get(disabled.turns)).toEqual([]);
    }),
  );

  it.effect("never runs two Dreams for one Agent at once", () =>
    Effect.gen(function* () {
      yield* setTime("2026-11-20T08:00:00Z");

      const { run, publish, turns, turnsRequested, statusShows, answer } = yield* startPlugin();

      yield* publish(said(ada, "hello"));
      yield* statusShows(ada, /last activity/);

      const manual = yield* run(["run", "--agent", ada.id]).pipe(
        Effect.forkChild({ startImmediately: true }),
      );

      yield* turnsRequested(1);
      yield* statusShows(ada, /dreaming now$/);

      const second = yield* Effect.flip(run(["run", "--agent", ada.id]));

      expect(second.message).toBe("Agent ada is already dreaming.");

      // The schedule finds Ada due but skips her while she dreams.
      yield* TestClock.adjust("1 hour");
      yield* settle;
      expect(yield* Ref.get(turns)).toHaveLength(1);

      yield* answer("No changes.");
      expect(yield* Fiber.join(manual)).toBe("No changes.");
      yield* statusShows(ada, /last dream 2026-11-20T08:00:00\.000Z {2}last activity \S+$/);
    }),
  );

  it.effect("stores the last Dream only after success, as the time it began", () =>
    Effect.gen(function* () {
      yield* setTime("2026-11-20T08:00:00Z");

      const { run, turns, turnsRequested, statusShows, answer, fail } = yield* startPlugin({
        enabled: false,
      });

      const failing = yield* run(["run", "--agent", ada.id]).pipe(
        Effect.flip,
        Effect.forkChild({ startImmediately: true }),
      );

      yield* turnsRequested(1);
      yield* TestClock.adjust("5 minutes");
      yield* fail("overloaded");
      expect((yield* Fiber.join(failing)).message).toBe("The Dream failed: overloaded");
      yield* statusShows(ada, /last dream never/);

      const succeeding = yield* run(["run", "--agent", ada.id]).pipe(
        Effect.forkChild({ startImmediately: true }),
      );

      yield* turnsRequested(2);
      yield* TestClock.adjust("10 minutes");
      yield* answer("Merged two pages.");
      expect(yield* Fiber.join(succeeding)).toBe("Merged two pages.");
      yield* statusShows(ada, /last dream 2026-11-20T08:05:00\.000Z/);

      const third = yield* run(["run", "--agent", ada.id]).pipe(
        Effect.forkChild({ startImmediately: true }),
      );

      yield* turnsRequested(3);
      yield* answer("No changes.");
      yield* Fiber.join(third);

      const prompts = (yield* Ref.get(turns)).map((turn) => turn.prompt);

      expect(prompts[0]).toContain("from the start: transcript_read with from 1");
      expect(prompts[1]).toContain("from the start: transcript_read with from 1");
      expect(prompts[2]).toContain('transcript_read with from "2026-11-20T08:05:00.000Z"');
      expect(prompts[2]).toContain("Merge duplicates");
    }),
  );

  it.effect("runs for the invoking Conversation's Agent and prints the summary", () =>
    Effect.gen(function* () {
      const { run, turnsRequested, answer } = yield* startPlugin({ enabled: false });

      const inBobsRoom = yield* run(["run"], inRoomOf(bob)).pipe(
        Effect.forkChild({ startImmediately: true }),
      );

      const [turn] = yield* turnsRequested(1);

      expect(turn?.agentId).toBe(bob.id);
      yield* answer("Forgot one stale plan.");
      expect(yield* Fiber.join(inBobsRoom)).toBe("Forgot one stale plan.");

      const nowhere = yield* Effect.flip(run(["run"], outside));
      const unknown = yield* Effect.flip(run(["run", "--agent", "nobody"]));

      expect(nowhere.message).toBe("Pass --agent <id>; there is no CAW_CONVERSATION_ID here.");
      expect(unknown.message).toBe("No agent nobody. Run `caw agent list`.");
    }),
  );
});
