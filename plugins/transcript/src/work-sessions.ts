import { Match, Option, Schema } from "effect";
import type { HarnessEvent } from "@gloaming/caw-plugin-sdk/harness";
import type { AgentId, ConversationId, SessionId } from "@gloaming/caw-plugin-sdk/ids";
import { EntryDraft } from "./entry-draft.ts";

/** The Transcript's own tools. Their calls are not recorded, or every search would find the searches. */
const transcriptToolNames = ["transcript_search", "transcript_read", "transcript_sql"];

/** True for a Transcript tool, bare or as the Claude Harness names it (`mcp__caw_transcript__transcript_sql`). */
const isTranscriptTool = (name: string) =>
  transcriptToolNames.some((own) => name === own || name.endsWith(`__${own}`));

/** Whose a live Session is, and the tool calls in it still waiting for their result. */
interface SessionPlace {
  readonly agentId: AgentId;
  /** `None` for a Background Turn's Session. */
  readonly conversationId: Option.Option<ConversationId>;
  /** Call id to tool name. */
  readonly calls: ReadonlyMap<string, string>;
}

/** The live Sessions the recorder saw open. */
export type WorkSessions = ReadonlyMap<SessionId, SessionPlace>;

export const opened = (
  sessions: WorkSessions,
  sessionId: SessionId,
  owner: { readonly agentId: AgentId; readonly conversationId: Option.Option<ConversationId> },
): WorkSessions => new Map(sessions).set(sessionId, { ...owner, calls: new Map() });

export const closed = (sessions: WorkSessions, sessionId: SessionId): WorkSessions => {
  const next = new Map(sessions);

  next.delete(sessionId);

  return next;
};

const withCalls = (
  sessions: WorkSessions,
  sessionId: SessionId,
  place: SessionPlace,
  calls: ReadonlyMap<string, string>,
): WorkSessions => new Map(sessions).set(sessionId, { ...place, calls });

const encodeInput = Schema.encodeSync(Schema.fromJsonString(Schema.Json));

/** The Sessions after a Harness event, and the entry it adds. */
export interface WorkStep {
  readonly sessions: WorkSessions;
  readonly draft: Option.Option<EntryDraft>;
}

/**
 * What a Harness event in `sessionId` adds to the Transcript. Nothing for a
 * Session the recorder never saw open, for a result with no recorded call,
 * for the Transcript's own tools, and for text in a Conversation's Session,
 * which `ReplySent` already records as the reply people saw.
 */
export const harnessStep = (
  sessions: WorkSessions,
  sessionId: SessionId,
  event: HarnessEvent,
): WorkStep => {
  const unchanged: WorkStep = { sessions, draft: Option.none() };
  const place = sessions.get(sessionId);

  if (place === undefined) {
    return unchanged;
  }

  const { agentId, conversationId } = place;

  return Match.valueTags(event, {
    ToolCall: ({ id, name, input }): WorkStep => {
      if (isTranscriptTool(name)) {
        return unchanged;
      }

      return {
        sessions: withCalls(sessions, sessionId, place, new Map(place.calls).set(id, name)),
        draft: Option.some(
          EntryDraft.ToolCall({
            agentId,
            sessionId,
            conversationId,
            tool: name,
            callId: id,
            input: encodeInput(input),
          }),
        ),
      };
    },
    ToolResult: ({ id, output, isError }): WorkStep => {
      const tool = place.calls.get(id);

      if (tool === undefined) {
        return unchanged;
      }

      const calls = new Map(place.calls);

      calls.delete(id);

      return {
        sessions: withCalls(sessions, sessionId, place, calls),
        draft: Option.some(
          EntryDraft.ToolResult({
            agentId,
            sessionId,
            conversationId,
            tool,
            callId: id,
            output,
            isError,
          }),
        ),
      };
    },
    Text: ({ text }): WorkStep =>
      Option.isSome(conversationId)
        ? unchanged
        : { sessions, draft: Option.some(EntryDraft.BackgroundText({ agentId, sessionId, text })) },
    TurnEnded: () => unchanged,
    Failed: () => unchanged,
    CursorUpdated: () => unchanged,
  });
};
