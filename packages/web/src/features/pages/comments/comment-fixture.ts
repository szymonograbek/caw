import type { CommentAnchor } from "@caw/plugin-web/page-comment";
import {
  Comment,
  CommentAuthor,
  CommentId,
  CommentThread,
  ThreadId,
  ThreadStatus,
  ThreadWork,
} from "@caw/plugin-web/page-comment";
import { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { DateTime } from "effect";
import { pageId } from "../page-fixture.ts";

/** Test data for the comments' stories, scenes and Api tests. */
export const researcher = {
  agentId: AgentId.make("agent-homelab"),
  agentName: "Homelab Researcher",
};

export const threadId = ThreadId.make("thread-1");

export const anchor: CommentAnchor = {
  quote: "Dell OptiPlex 7080 Micro",
  prefix: "Buy a used ",
  suffix: " (i5-10500T, 16 GB, 512 GB)",
};

const at = DateTime.makeUnsafe("2026-12-03T09:30:00Z");

export const personComment = (text: string, id = "comment-1"): Comment =>
  new Comment({ id: CommentId.make(id), author: CommentAuthor.cases.Person.make({}), text, at });

export const agentComment = (text: string, id = "comment-2", agent = researcher): Comment =>
  new Comment({ id: CommentId.make(id), author: CommentAuthor.cases.Agent.make(agent), text, at });

export const thread = (overrides: Partial<CommentThread> = {}): CommentThread =>
  new CommentThread({
    id: threadId,
    pageId,
    anchor,
    comments: [personComment("Is this one quiet enough for the living room?")],
    status: ThreadStatus.cases.Open.make({}),
    work: ThreadWork.cases.Idle.make({}),
    ...overrides,
  });
