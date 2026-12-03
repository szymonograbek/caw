import { DraftKey, Page, PageEntry, PageId, PageWork } from "@caw/plugin-web/page";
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
import type { AgentSummary } from "@caw/plugin-web/web-agent";
import { WebMessage } from "@caw/plugin-web/web-message";
import { AgentId, ChannelMessageId } from "@gloaming/caw-plugin-sdk/ids";
import { DateTime, Option } from "effect";

export const agentId = AgentId.make("agent-1");

export const chatMessage = (seq: number, role: "person" | "agent", text: string) =>
  new WebMessage({
    id: ChannelMessageId.make(`message-${seq}`),
    agentId,
    seq,
    role,
    text,
    at: DateTime.makeUnsafe(seq * 1000),
  });

export const pageId = PageId.make("homelab-pc-research");

/** The key of a new Page's draft. */
export const draftKey = DraftKey.make("k7q2m9x4t1b8");

export const shopping = {
  id: AgentId.make("agent-shopping"),
  name: "Shopping",
  handle: "shopping",
  description: Option.none(),
};

export const agent = (id: string, name: string): AgentSummary => ({
  id: AgentId.make(id),
  name,
  handle: name.toLowerCase(),
  description: Option.none(),
});

export const page = (content: string, overrides: Partial<Page> = {}): Page =>
  new Page({
    id: pageId,
    title: "Homelab PC research",
    parentId: Option.none(),
    content,
    work: PageWork.cases.Idle.make({}),
    present: [],
    ...overrides,
  });

export const entry = (
  id: string,
  title: string,
  parentId: Option.Option<string>,
  work: PageWork = PageWork.cases.Idle.make({}),
): PageEntry =>
  new PageEntry({
    id: PageId.make(id),
    title,
    parentId: Option.map(parentId, (parent) => PageId.make(parent)),
    work,
  });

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

export const agentComment = (text: string, id = "comment-2", author = researcher): Comment =>
  new Comment({ id: CommentId.make(id), author: CommentAuthor.cases.Agent.make(author), text, at });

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
