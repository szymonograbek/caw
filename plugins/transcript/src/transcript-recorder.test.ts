import { describe, expect, it } from "@effect/vitest";
import { DateTime, Effect, Schema } from "effect";
import { SqlClient } from "effect/sql";
import { TestClock } from "effect/testing";
import { CawEvent } from "@gloaming/caw-plugin-sdk/events";
import { HarnessEvent } from "@gloaming/caw-plugin-sdk/harness";
import type { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { SessionId } from "@gloaming/caw-plugin-sdk/ids";
import {
  agentA,
  agentB,
  backgroundSessionOpened,
  conversationOf,
  conversationSessionOpened,
  harnessReported,
  inConversation,
  replied,
  said,
  sqlite,
  startPlugin,
  startPluginWith,
  toolCalled,
  toolReturned,
} from "./testing/transcript-plugin-fixture.ts";

const room = conversationOf(agentA, "room");
const elsewhere = conversationOf(agentB, "b-room");

/** Every stored entry of `agent`, in order, as the table holds it. */
const stored = (agent: AgentId) =>
  Effect.flatMap(
    SqlClient.SqlClient,
    (sql) => sql`
      SELECT seq, kind, author, text, tool, call_id, is_error, session_id, conversation_id
      FROM plugin_transcript_entries WHERE agent_id = ${agent} ORDER BY seq
    `,
  );

describe("the Transcript records work", () => {
  it.effect("records a Conversation Session's tool calls and results, not its text", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(DateTime.toEpochMillis(DateTime.makeUnsafe("2026-12-01T09:14:00Z")));
      const { call, publish, recorded, readAll } = yield* startPlugin([room]);

      yield* publish(
        conversationSessionOpened("s1", room),
        said(room, "Ada", "What is in the folder?"),
        toolCalled("s1", "call-1", "Bash", "ls"),
        toolReturned("s1", "call-1", "notes.md", false),
        harnessReported("s1", HarnessEvent.Text({ text: "There is notes.md." })),
        replied(room, "There is notes.md."),
      );
      yield* recorded(agentA, 4);

      expect(yield* stored(agentA)).toEqual([
        {
          seq: 1,
          kind: "message",
          author: "Ada",
          text: "What is in the folder?",
          tool: null,
          call_id: null,
          is_error: 0,
          session_id: null,
          conversation_id: "room",
        },
        {
          seq: 2,
          kind: "tool_call",
          author: "agent",
          text: '{"input":"ls"}',
          tool: "Bash",
          call_id: "call-1",
          is_error: 0,
          session_id: "s1",
          conversation_id: "room",
        },
        {
          seq: 3,
          kind: "tool_result",
          author: "tool",
          text: "notes.md",
          tool: "Bash",
          call_id: "call-1",
          is_error: 0,
          session_id: "s1",
          conversation_id: "room",
        },
        {
          seq: 4,
          kind: "reply",
          author: "agent",
          text: "There is notes.md.",
          tool: null,
          call_id: null,
          is_error: 0,
          session_id: null,
          conversation_id: "room",
        },
      ]);
      expect(yield* readAll(agentA)).toBe(
        [
          "#1 2026-12-01 09:14 Ada: What is in the folder?",
          '#2 2026-12-01 09:14 agent called Bash: {"input":"ls"}',
          "#3 2026-12-01 09:14 Bash returned: notes.md",
          "#4 2026-12-01 09:14 agent: There is notes.md.",
        ].join("\n"),
      );
      expect(yield* call(inConversation(room))("transcript_read", { from: 1 })).toBe(
        [
          "#1 2026-12-01 09:14 Ada: What is in the folder?",
          "#4 2026-12-01 09:14 agent: There is notes.md.",
        ].join("\n"),
      );
    }).pipe(Effect.provide(sqlite)),
  );

  it.effect("records a Background Turn's prompt, text and failed tool results", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(DateTime.toEpochMillis(DateTime.makeUnsafe("2026-12-01T09:14:00Z")));
      const { call, publish, recorded, readAll } = yield* startPlugin([room]);

      yield* publish(
        backgroundSessionOpened("bg", agentA),
        CawEvent.BackgroundTurnStarted({
          sessionId: SessionId.make("bg"),
          agentId: agentA,
          prompt: "Tidy your Memories",
        }),
        toolCalled("bg", "call-1", "Read", "missing.md"),
        toolReturned("bg", "call-1", "No such file", true),
        harnessReported("bg", HarnessEvent.Text({ text: "Nothing to tidy." })),
      );
      yield* recorded(agentA, 4);

      expect(yield* readAll(agentA)).toBe(
        [
          "#1 2026-12-01 09:14 background task: Tidy your Memories",
          '#2 2026-12-01 09:14 agent called Read: {"input":"missing.md"}',
          "#3 2026-12-01 09:14 Read failed: No such file",
          "#4 2026-12-01 09:14 agent (background): Nothing to tidy.",
        ].join("\n"),
      );
      expect(
        (yield* stored(agentA)).map((row) => [row["session_id"], row["conversation_id"]]),
      ).toEqual([
        ["bg", null],
        ["bg", null],
        ["bg", null],
        ["bg", null],
      ]);
      expect(
        yield* call(inConversation(room))("transcript_search", { query: "tidy", include: "all" }),
      ).toContain("background task: Tidy your Memories");
      expect(yield* call(inConversation(room))("transcript_search", { query: "tidy" })).toBe(
        "Nothing in the transcript matches.",
      );
    }).pipe(Effect.provide(sqlite)),
  );

  it.effect(
    "skips the Transcript's own tools, unknown Sessions, orphan results and closed Sessions",
    () =>
      Effect.gen(function* () {
        const { publish, recorded } = yield* startPlugin([room]);

        yield* publish(
          conversationSessionOpened("s1", room),
          toolCalled("s1", "own", "mcp__caw_transcript__transcript_sql", "SELECT 1"),
          toolReturned("s1", "own", "columns: [1]", false),
          toolCalled("s1", "bare", "transcript_search", "deploy"),
          toolReturned("s1", "bare", "#1 …", false),
          toolCalled("never-opened", "call-x", "Bash", "ls"),
          toolReturned("s1", "orphan", "no call", false),
          toolCalled("s1", "open-call", "Bash", "sleep 1"),
          CawEvent.SessionClosed({ sessionId: SessionId.make("s1"), reason: "idle" }),
          toolReturned("s1", "open-call", "too late", false),
          conversationSessionOpened("s2", room),
          CawEvent.SessionLost({
            sessionId: SessionId.make("s2"),
            replacement: SessionId.make("s3"),
          }),
          toolCalled("s2", "lost", "Bash", "ls"),
          said(room, "Ada", "last"),
        );
        yield* recorded(agentA, 2);

        expect((yield* stored(agentA)).map((row) => [row["kind"], row["text"]])).toEqual([
          ["tool_call", '{"input":"sleep 1"}'],
          ["message", "last"],
        ]);
      }).pipe(Effect.provide(sqlite)),
  );

  it.effect("records only what was said when recordWork is off", () =>
    Effect.gen(function* () {
      const { publish, recorded } = yield* startPluginWith([room], { recordWork: false });

      yield* publish(
        backgroundSessionOpened("bg", agentA),
        CawEvent.BackgroundTurnStarted({
          sessionId: SessionId.make("bg"),
          agentId: agentA,
          prompt: "Tidy",
        }),
        toolCalled("bg", "call-1", "Bash", "ls"),
        toolReturned("bg", "call-1", "notes.md", false),
        harnessReported("bg", HarnessEvent.Text({ text: "Done." })),
        said(room, "Ada", "only this"),
      );
      yield* recorded(agentA, 1);

      expect((yield* stored(agentA)).map((row) => row["kind"])).toEqual(["message"]);
    }).pipe(Effect.provide(sqlite)),
  );

  it.effect.prop(
    "numbers each Agent's entries 1, 2, 3… in order across interleaved Sessions",
    {
      steps: Schema.Array(
        Schema.Struct({
          agent: Schema.Literals(["a", "b"]),
          act: Schema.Literals(["say", "work", "text"]),
        }),
      ).check(Schema.isMaxLength(16)),
    },
    ({ steps }) =>
      Effect.gen(function* () {
        const { publish, recorded, readAll } = yield* startPlugin([room, elsewhere]);
        // A works in a Conversation's Session, whose text is not recorded; B in a Background Turn.
        const sessionOf = { a: "sa", b: "sb" } as const;
        const conversation = { a: room, b: elsewhere } as const;
        const expected = { a: 0, b: 0 };

        yield* publish(
          conversationSessionOpened("sa", room),
          backgroundSessionOpened("sb", agentB),
        );

        for (const [index, { agent, act }] of steps.entries()) {
          const session = sessionOf[agent];
          const callId = `call-${index}`;

          if (act === "say") {
            expected[agent] += 1;
            yield* publish(said(conversation[agent], "Ada", `step ${index}`));
          } else if (act === "work") {
            expected[agent] += 2;
            yield* publish(
              toolCalled(session, callId, "Bash", `step ${index}`),
              toolReturned(session, callId, "ok", false),
            );
          } else {
            expected[agent] += agent === "b" ? 1 : 0;
            yield* publish(harnessReported(session, HarnessEvent.Text({ text: `step ${index}` })));
          }
        }

        yield* publish(said(room, "Ada", "end"), said(elsewhere, "Bob", "end"));
        yield* recorded(agentA, expected.a + 1);
        yield* recorded(agentB, expected.b + 1);

        const seqs = (agent: AgentId) =>
          readAll(agent).pipe(
            Effect.map((text) =>
              text.split("\n").map((line) => Number(line.split(" ")[0]?.slice(1))),
            ),
          );

        const a = yield* seqs(agentA);
        const b = yield* seqs(agentB);

        return (
          a.length === expected.a + 1 &&
          a.every((seq, index) => seq === index + 1) &&
          b.length === expected.b + 1 &&
          b.every((seq, index) => seq === index + 1)
        );
      }).pipe(Effect.provide(sqlite)),
    { arbitrary: { runs: 15, seed: 7 } },
  );
});
