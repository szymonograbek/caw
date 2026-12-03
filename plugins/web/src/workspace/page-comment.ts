import { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { Schema } from "effect";
import { PageId } from "./page.ts";

/** One comment thread on a Page. */
export const ThreadId = Schema.NonEmptyString.pipe(Schema.brand("ThreadId"));

export type ThreadId = typeof ThreadId.Type;

/** One comment in a thread. */
export const CommentId = Schema.NonEmptyString.pipe(Schema.brand("CommentId"));

export type CommentId = typeof CommentId.Type;

/**
 * Where a thread sits on its Page: the text the person selected, as the
 * reader sees it rather than as Markdown, with up to 32 characters before and
 * after it to tell repeated quotes apart. Pages change under a thread, so the
 * client finds the quote again on every render; when it is gone the thread
 * is shown detached, never dropped.
 */
export const CommentAnchor = Schema.Struct({
  quote: Schema.NonEmptyString,
  prefix: Schema.String,
  suffix: Schema.String,
});

export type CommentAnchor = typeof CommentAnchor.Type;

/** Who wrote a comment: the person using the web app, or an Agent with `caw page comment`. */
export const CommentAuthor = Schema.TaggedUnion({
  Person: {},
  Agent: { agentId: AgentId, agentName: Schema.String },
});

export type CommentAuthor = typeof CommentAuthor.Type;

export class Comment extends Schema.Class<Comment, { readonly brand: unique symbol }>("Comment")({
  id: CommentId,
  author: CommentAuthor,
  text: Schema.NonEmptyString,
  at: Schema.DateTimeUtcFromString,
}) {}

/** Open until someone resolves it; reopening it, or a new reply, makes it Open again. */
export const ThreadStatus = Schema.TaggedUnion({
  Open: {},
  Resolved: { at: Schema.DateTimeUtcFromString },
});

export type ThreadStatus = typeof ThreadStatus.Type;

/** Whether an Agent is answering the thread right now. */
export const ThreadWork = Schema.TaggedUnion({
  Idle: {},
  Replying: { agentId: AgentId, agentName: Schema.String },
});

export type ThreadWork = typeof ThreadWork.Type;

/** A thread with its comments, oldest first; the first comment opened it. */
export class CommentThread extends Schema.Class<CommentThread, { readonly brand: unique symbol }>(
  "CommentThread",
)({
  id: ThreadId,
  pageId: PageId,
  anchor: CommentAnchor,
  comments: Schema.NonEmptyArray(Comment),
  status: ThreadStatus,
  work: ThreadWork,
}) {}

/** What `POST /pages/:id/comments` takes: where the thread sits and its first comment. */
export const NewThread = Schema.Struct({ anchor: CommentAnchor, text: Schema.NonEmptyString });

export type NewThread = typeof NewThread.Type;

/** What `POST /comments/:threadId/replies` takes. */
export const NewReply = Schema.Struct({ text: Schema.NonEmptyString });

export type NewReply = typeof NewReply.Type;
