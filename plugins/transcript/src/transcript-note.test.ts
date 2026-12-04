import { describe, expect, it } from "@effect/vitest";
import { DateTime, Effect } from "effect";
import { TestClock } from "effect/testing";
import {
  agentA,
  agentB,
  conversationOf,
  replied,
  said,
  sqlite,
  startPlugin,
} from "./testing/transcript-plugin-fixture.ts";
import { TranscriptSeq } from "./transcript-entry.ts";
import { transcriptNote } from "./transcript-note.ts";

const discord = conversationOf(agentA, "discord-room");
const web = conversationOf(agentA, "web-chat");
const elsewhere = conversationOf(agentB, "b-room");

const at = (iso: string) => DateTime.makeUnsafe(iso);

describe("the Transcript note at SessionOpening", () => {
  it.effect("says how many entries the Agent's Transcript holds and the days they span", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(DateTime.toEpochMillis(at("2026-11-20T23:30:00Z")));
      const { publish, recorded, openSession } = yield* startPlugin([discord, web, elsewhere]);

      yield* publish(said(discord, "Ada", "The deploy key lives in 1Password"));
      yield* recorded(agentA, 1);
      yield* TestClock.setTime(DateTime.toEpochMillis(at("2026-11-22T08:00:00Z")));
      yield* publish(
        said(elsewhere, "Bob", "Unrelated"),
        replied(discord, "Noted."),
        said(web, "Ada", "And the staging host is kestrel"),
      );
      yield* recorded(agentA, 3);

      expect(yield* openSession(agentA)).toEqual([
        [
          "<transcript>",
          "Your Transcript holds 3 entries (#1 to #3) from 2026-11-20 to 2026-11-22 UTC: everything said in every Conversation bound to you, your background tasks, and the tools you called. What dropped out of your context is still there: transcript_search before saying you don't know or don't remember something said earlier, and transcript_sql for what you did, when, or how often.",
          "</transcript>",
        ].join("\n"),
      ]);
    }).pipe(Effect.provide(sqlite)),
  );

  it.effect("adds nothing while the Agent's Transcript is empty", () =>
    Effect.gen(function* () {
      const { publish, recorded, openSession } = yield* startPlugin([discord, elsewhere]);

      yield* publish(said(elsewhere, "Bob", "Only B has spoken"));
      yield* recorded(agentB, 1);

      expect(yield* openSession(agentA)).toEqual([]);
    }).pipe(Effect.provide(sqlite)),
  );

  it("counts a single entry in the singular", () => {
    const note = transcriptNote(
      {
        last: TranscriptSeq.make(1),
        firstAt: at("2026-11-20T08:00:00Z"),
        lastAt: at("2026-11-20T08:00:00Z"),
      },
      true,
    );

    expect(note).toContain("holds 1 entry (#1) from 2026-11-20 to 2026-11-20 UTC");
  });

  it("claims no tool calls or background tasks when work is not recorded", () => {
    const note = transcriptNote(
      {
        last: TranscriptSeq.make(2),
        firstAt: at("2026-11-20T08:00:00Z"),
        lastAt: at("2026-11-20T08:00:00Z"),
      },
      false,
    );

    expect(note).toContain("UTC: everything said in every Conversation bound to you. What");
  });
});
