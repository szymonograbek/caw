import { PageId } from "@caw/plugin-web/page";
import { CommentAnchor, CommentThread, ThreadId, ThreadStatus } from "@caw/plugin-web/page-comment";
import { Option, Schema } from "effect";
import { defineTaggedUnion } from "foldkit/schema";
import { ApiProblem } from "../../../runtime/api-problem.ts";
import { Refresh } from "../../../shared/refresh.ts";
import type { Highlight } from "../../../ui/page-editor/highlights.ts";

/** Something the person wrote, on its way to Caw. */
export const Send = defineTaggedUnion({
  Writing: {},
  Sending: {},
  Failed: { problem: ApiProblem },
});

export type Send = typeof Send.Type;

/** The Page's threads. `reload` follows a change Caw announced. */
export const Threads = defineTaggedUnion({
  Loading: {},
  Failed: { problem: ApiProblem },
  Loaded: { threads: Schema.Array(CommentThread), reload: Refresh },
});

export type Threads = typeof Threads.Type;

/** A new thread being written on the quote the person selected. */
export const Composer = defineTaggedUnion({
  Closed: {},
  Open: { anchor: CommentAnchor, text: Schema.String, send: Send },
});

export type Composer = typeof Composer.Type;

/** A reply being written in one thread. */
export const ReplyDraft = Schema.Struct({ threadId: ThreadId, text: Schema.String, send: Send });

export type ReplyDraft = typeof ReplyDraft.Type;

/** A thread being resolved or reopened, or the change that failed. */
export const StatusChange = defineTaggedUnion({
  Resolving: { threadId: ThreadId },
  Reopening: { threadId: ThreadId },
  Failed: { threadId: ThreadId, problem: ApiProblem },
});

export type StatusChange = typeof StatusChange.Type;

/** Whether the resolved threads show, under their heading. */
const ResolvedList = Schema.Literals(["Collapsed", "Expanded"]);

/** The comments on one Page, beside its text. */
export const Model = Schema.Struct({
  pageId: PageId,
  threads: Threads,
  composer: Composer,
  replies: Schema.Array(ReplyDraft),
  statusChanges: Schema.Array(StatusChange),
  /** The thread the person is looking at, its quote marked more strongly in the text. */
  maybeSelected: Schema.Option(ThreadId),
  resolvedList: ResolvedList,
  /** Threads whose quote the Page no longer holds, as the editor last found them. */
  detached: Schema.Array(ThreadId),
});

export type Model = typeof Model.Type;

export const isOpen = (thread: CommentThread): boolean => ThreadStatus.guards.Open(thread.status);

/** The threads Caw has, none until they load. */
const loadedThreads = (threads: Threads): ReadonlyArray<CommentThread> =>
  Threads.match(threads, {
    Loading: () => [],
    Failed: () => [],
    Loaded: ({ threads: loaded }) => loaded,
  });

/** The reply being written in `threadId`, if any. */
export const replyOf = (model: Model, threadId: ThreadId): Option.Option<ReplyDraft> =>
  Option.fromNullishOr(model.replies.find((reply) => reply.threadId === threadId));

/** The resolve or reopen of `threadId` in flight or failed, if any. */
export const statusChangeOf = (model: Model, threadId: ThreadId): Option.Option<StatusChange> =>
  Option.fromNullishOr(model.statusChanges.find((change) => change.threadId === threadId));

/** What the editor marks in the text: each open thread's quote, the one in view more strongly. */
export const highlightsOf = (model: Model): ReadonlyArray<Highlight> =>
  loadedThreads(model.threads)
    .filter(isOpen)
    .map((thread) => ({
      id: thread.id,
      anchor: thread.anchor,
      emphasis: Option.exists(model.maybeSelected, (id) => id === thread.id)
        ? ("Selected" as const)
        : ("Normal" as const),
    }));
