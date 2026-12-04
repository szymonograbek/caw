import { Data, Option } from "effect";
import type { AgentId, ConversationId, SessionId } from "@gloaming/caw-plugin-sdk/ids";
import type { SaidKind } from "./transcript-entry.ts";
import { agentAuthor, backgroundAuthor, toolAuthor } from "./transcript-entry.ts";
import type { entriesTable } from "./transcript-table.ts";

/** An entry before it gets its seq and time. Tool fields exist only on tool entries. */
export type EntryDraft = Data.TaggedEnum<{
  /** Something said in one of the Agent's Conversations. */
  Said: {
    readonly agentId: AgentId;
    readonly conversationId: ConversationId;
    readonly kind: SaidKind;
    readonly author: string;
    readonly text: string;
  };
  /** `input` is the call's input as compact JSON. */
  ToolCall: {
    readonly agentId: AgentId;
    readonly sessionId: SessionId;
    readonly conversationId: Option.Option<ConversationId>;
    readonly tool: string;
    readonly callId: string;
    readonly input: string;
  };
  ToolResult: {
    readonly agentId: AgentId;
    readonly sessionId: SessionId;
    readonly conversationId: Option.Option<ConversationId>;
    readonly tool: string;
    readonly callId: string;
    readonly output: string;
    readonly isError: boolean;
  };
  BackgroundPrompt: {
    readonly agentId: AgentId;
    readonly sessionId: SessionId;
    readonly prompt: string;
  };
  /** One assistant text block of a Background Turn. */
  BackgroundText: {
    readonly agentId: AgentId;
    readonly sessionId: SessionId;
    readonly text: string;
  };
}>;

export const EntryDraft = Data.taggedEnum<EntryDraft>();

/** The longest text each kind of work entry keeps, not counting the cut marker. */
export const entryCaps = {
  toolCall: 2000,
  toolResult: 4000,
  background: 8000,
} as const;

/** How much of a cut tool result's end is kept: errors and summaries come last. */
const resultTail = 1000;

const isLowSurrogate = (code: number) => code >= 0xdc00 && code <= 0xdfff;

/** Moves `index` back off the second half of a surrogate pair, so a cut never splits a character. */
const boundary = (text: string, index: number) =>
  isLowSurrogate(text.charCodeAt(index)) ? index - 1 : index;

/**
 * `text` when it fits in `cap` characters. Otherwise its first `cap - tail`
 * and last `tail` characters, joined by `[… N chars cut …]`.
 */
export const cutText = (text: string, cap: number, tail: number): string => {
  if (text.length <= cap) {
    return text;
  }

  const headEnd = boundary(text, cap - tail);
  const tailStart = tail === 0 ? text.length : boundary(text, text.length - tail);

  return `${text.slice(0, headEnd)}[… ${tailStart - headEnd} chars cut …]${text.slice(tailStart)}`;
};

/** A row of `plugin_transcript_entries` without its seq and time. */
export type EntryRow = Omit<typeof entriesTable.$inferInsert, "seq" | "at">;

const noTool = { sessionId: null, tool: null, callId: null, isError: false } as const;

/** The row a draft is stored as, its text cut to the kind's cap. */
export const entryRow = (draft: EntryDraft): EntryRow =>
  EntryDraft.$match(draft, {
    Said: ({ agentId, conversationId, kind, author, text }): EntryRow => ({
      ...noTool,
      agentId,
      conversationId,
      kind,
      author,
      text,
    }),
    ToolCall: ({ agentId, sessionId, conversationId, tool, callId, input }): EntryRow => ({
      agentId,
      sessionId,
      conversationId: Option.getOrNull(conversationId),
      kind: "tool_call",
      author: agentAuthor,
      text: cutText(input, entryCaps.toolCall, 0),
      tool,
      callId,
      isError: false,
    }),
    ToolResult: ({
      agentId,
      sessionId,
      conversationId,
      tool,
      callId,
      output,
      isError,
    }): EntryRow => ({
      agentId,
      sessionId,
      conversationId: Option.getOrNull(conversationId),
      kind: "tool_result",
      author: toolAuthor,
      text: cutText(output, entryCaps.toolResult, resultTail),
      tool,
      callId,
      isError,
    }),
    BackgroundPrompt: ({ agentId, sessionId, prompt }): EntryRow => ({
      ...noTool,
      agentId,
      sessionId,
      conversationId: null,
      kind: "background_prompt",
      author: backgroundAuthor,
      text: cutText(prompt, entryCaps.background, 0),
    }),
    BackgroundText: ({ agentId, sessionId, text }): EntryRow => ({
      ...noTool,
      agentId,
      sessionId,
      conversationId: null,
      kind: "background_text",
      author: agentAuthor,
      text: cutText(text, entryCaps.background, 0),
    }),
  });
