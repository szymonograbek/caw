import { describe, expect, it } from "@effect/vitest";
import { DateTime, Effect } from "effect";
import { TestClock } from "effect/testing";
import {
  agentA,
  agentB,
  conversationOf,
  inConversation,
  replied,
  said,
  sqlite,
  startPlugin,
  taskDelivered,
} from "./testing/transcript-plugin-fixture.ts";

const discord = conversationOf(agentA, "discord-room");
const web = conversationOf(agentA, "web-chat");
const elsewhere = conversationOf(agentB, "b-room");

const lineCount = (text: string) => text.split("\n").length;

describe("transcript", () => {
  it.effect("numbers an Agent's entries from all its Conversations in one series", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(DateTime.toEpochMillis(DateTime.makeUnsafe("2026-11-20T08:12:00Z")));
      const { call, publish, recorded } = yield* startPlugin([discord, web, elsewhere]);

      yield* publish(
        said(discord, "Ada", "The deploy key lives in 1Password"),
        said(elsewhere, "Bob", "Unrelated"),
        replied(discord, "Noted."),
        said(web, "Ada", "And the staging host is kestrel"),
        taskDelivered(web, "Water the plants"),
      );
      yield* recorded(agentA, 4);
      yield* recorded(agentB, 1);

      const read = yield* call(inConversation(web))("transcript_read", { from: 1 });

      const fromThree = yield* call(inConversation(web))("transcript_read", {
        from: 3,
        count: 1,
      });

      const pastTheEnd = yield* call(inConversation(web))("transcript_read", { from: 9 });

      expect(read).toBe(
        [
          "#1 2026-11-20 08:12 Ada: The deploy key lives in 1Password",
          "#2 2026-11-20 08:12 agent: Noted.",
          "#3 2026-11-20 08:12 Ada: And the staging host is kestrel",
          "#4 2026-11-20 08:12 schedule: Water the plants",
        ].join("\n"),
      );
      expect(fromThree).toBe("#3 2026-11-20 08:12 Ada: And the staging host is kestrel");
      expect(pastTheEnd).toBe("The transcript has no entries from #9 on.");
    }).pipe(Effect.provide(sqlite)),
  );

  it.effect("never shows another Agent's entries", () =>
    Effect.gen(function* () {
      const { call, publish, recorded } = yield* startPlugin([discord, elsewhere]);

      yield* publish(said(elsewhere, "Bob", "The vault code is 4417"));
      yield* recorded(agentB, 1);

      const tool = call(inConversation(discord));

      expect(yield* tool("transcript_search", { query: "vault code" })).toBe(
        "Nothing in the transcript matches.",
      );
      expect(yield* tool("transcript_read", { from: 1 })).toBe(
        "The transcript has no entries from #1 on.",
      );
      expect(yield* call(inConversation(elsewhere))("transcript_search", { query: "vault" })).toBe(
        "#1 1970-01-01 00:00 Bob: The vault code is 4417",
      );
    }).pipe(Effect.provide(sqlite)),
  );

  it.effect("ranks the entry with the exact phrase first", () =>
    Effect.gen(function* () {
      const { call, publish, recorded } = yield* startPlugin([discord]);

      yield* publish(
        said(discord, "Ada", "The plan is green, and the light by the door is blue"),
        said(discord, "Ada", "Light the green lamp tonight"),
        said(discord, "Ada", "Our door is green; the green light means go"),
        said(discord, "Ada", "Nothing to see here"),
      );
      yield* recorded(agentA, 4);

      const found = yield* call(inConversation(discord))("transcript_search", {
        query: "green light",
      });

      const ranked = found.split("\n").map((line) => line.split(" ")[0]);

      expect(ranked[0]).toBe("#3");
      expect(ranked.toSorted((a, b) => (a ?? "").localeCompare(b ?? ""))).toEqual([
        "#1",
        "#2",
        "#3",
      ]);
    }).pipe(Effect.provide(sqlite)),
  );

  it.effect("searches FTS syntax as plain words, and needs at least one word", () =>
    Effect.gen(function* () {
      const { call, publish, recorded } = yield* startPlugin([discord]);
      const tool = call(inConversation(discord));

      yield* publish(said(discord, "Ada", "Use the near-term plan, not the star one"));
      yield* recorded(agentA, 1);

      for (const query of [
        '"plan',
        "star*",
        "NEAR(plan",
        "-term",
        "plan AND OR NOT",
        "text:plan",
      ]) {
        expect([query, yield* tool("transcript_search", { query })]).toEqual([
          query,
          expect.stringMatching(/^#1 /),
        ]);
      }

      const empty = yield* Effect.flip(tool("transcript_search", { query: ' "*" - ( ' }));
      const tooMany = yield* Effect.flip(tool("transcript_search", { query: "plan", limit: 21 }));

      expect(empty.message).toBe("The query has no words to search for.");
      expect(tooMany.message).toContain("Invalid input");
    }).pipe(Effect.provide(sqlite)),
  );

  it.effect("returns 10 search hits and 20 read entries by default, fewer when asked", () =>
    Effect.gen(function* () {
      const { call, publish, recorded } = yield* startPlugin([discord]);
      const tool = call(inConversation(discord));

      yield* publish(
        ...Array.from({ length: 25 }, (_, n) => said(discord, "Ada", `kettle note ${n + 1}`)),
      );
      yield* recorded(agentA, 25);

      expect(lineCount(yield* tool("transcript_search", { query: "kettle" }))).toBe(10);
      expect(lineCount(yield* tool("transcript_search", { query: "kettle", limit: 3 }))).toBe(3);
      expect(lineCount(yield* tool("transcript_read", { from: 1 }))).toBe(20);
    }).pipe(Effect.provide(sqlite)),
  );

  it.effect("reads from the first entry at or after an ISO time", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(DateTime.toEpochMillis(DateTime.makeUnsafe("2026-11-20T08:00:00Z")));
      const { call, publish, recorded } = yield* startPlugin([discord]);
      const tool = call(inConversation(discord));

      yield* publish(said(discord, "Ada", "My favorite color is blue"));
      yield* recorded(agentA, 1);
      yield* TestClock.setTime(DateTime.toEpochMillis(DateTime.makeUnsafe("2026-11-20T09:00:00Z")));
      yield* publish(said(discord, "Ada", "It is green now"), replied(discord, "Noted."));
      yield* recorded(agentA, 3);

      expect(yield* tool("transcript_read", { from: "2026-11-20T08:30:00Z" })).toBe(
        ["#2 2026-11-20 09:00 Ada: It is green now", "#3 2026-11-20 09:00 agent: Noted."].join(
          "\n",
        ),
      );
      expect(yield* tool("transcript_read", { from: "2026-11-20T09:00:00Z", count: 1 })).toBe(
        "#2 2026-11-20 09:00 Ada: It is green now",
      );
      expect(yield* tool("transcript_read", { from: "2026-11-20T09:30:00Z" })).toBe(
        "The transcript has no entries since 2026-11-20T09:30:00.000Z.",
      );

      const unreadable = yield* Effect.flip(tool("transcript_read", { from: "yesterday" }));

      expect(unreadable.message).toContain("Invalid input");
    }).pipe(Effect.provide(sqlite)),
  );
});
