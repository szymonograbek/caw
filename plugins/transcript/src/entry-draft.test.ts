import { describe, expect, it } from "@effect/vitest";
import { Option, Schema } from "effect";
import { AgentId, SessionId } from "@gloaming/caw-plugin-sdk/ids";
import { cutText, EntryDraft, entryCaps, entryRow } from "./entry-draft.ts";

const marker = /\[… (\d+) chars cut …\]/;

const agentId = AgentId.make("agent-a");
const sessionId = SessionId.make("s1");

describe("cutText", () => {
  it.prop(
    "keeps text within the cap whole, and cuts longer text to its head, a marker and its tail",
    {
      text: Schema.String.check(Schema.isMaxLength(400)),
      cap: Schema.Int.check(Schema.isBetween({ minimum: 20, maximum: 200 })),
      tail: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 15 })),
    },
    ({ text, cap, tail }) => {
      const kept = cutText(text, cap, tail);

      if (text.length <= cap) {
        return kept === text;
      }

      const found = marker.exec(kept);

      if (found === null) {
        return false;
      }

      const head = kept.slice(0, found.index);
      const end = kept.slice(found.index + found[0].length);

      return (
        text.startsWith(head) &&
        text.endsWith(end) &&
        head.length + end.length + Number(found[1]) === text.length &&
        head.length + end.length <= cap + 1 &&
        head.length >= cap - tail - 1 &&
        kept.isWellFormed() === text.isWellFormed()
      );
    },
    { arbitrary: { seed: 7 } },
  );

  it("never splits a character made of two UTF-16 units", () => {
    expect(cutText("ab😀cdef", 3, 0)).toBe("ab[… 6 chars cut …]");
    expect(cutText("abcde😀f", 5, 2)).toBe("abc[… 2 chars cut …]😀f");
  });
});

describe("entryRow", () => {
  it("cuts each kind of work to its cap and keeps a result's last 1000 characters", () => {
    const long = "x".repeat(9000);

    const call = entryRow(
      EntryDraft.ToolCall({
        agentId,
        sessionId,
        conversationId: Option.none(),
        tool: "Bash",
        callId: "c1",
        input: long,
      }),
    );

    const result = entryRow(
      EntryDraft.ToolResult({
        agentId,
        sessionId,
        conversationId: Option.none(),
        tool: "Bash",
        callId: "c1",
        output: `${"h".repeat(5000)}${"t".repeat(1000)}`,
        isError: true,
      }),
    );

    const prompt = entryRow(EntryDraft.BackgroundPrompt({ agentId, sessionId, prompt: long }));

    expect(call.text).toBe(`${"x".repeat(entryCaps.toolCall)}[… 7000 chars cut …]`);
    expect(result.text).toBe(`${"h".repeat(3000)}[… 2000 chars cut …]${"t".repeat(1000)}`);
    expect(result.isError).toBe(true);
    expect(prompt.text).toBe(`${"x".repeat(entryCaps.background)}[… 1000 chars cut …]`);
  });
});
