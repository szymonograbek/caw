import { asc, eq, max } from "drizzle-orm";
import * as SqliteDrizzle from "drizzle-orm/effect-sqlite-bun";
import {
  Array as Arr,
  Context,
  DateTime,
  Effect,
  Layer,
  Option,
  PubSub,
  Schema,
  Semaphore,
  Stream,
} from "effect";
import { SecureRandom } from "effect/crypto";
import { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { PageId, WorkspaceEvent } from "./page.ts";
import type { CommentAnchor } from "./page-comment.ts";
import { Comment, CommentAuthor, CommentId, ThreadId, ThreadStatus } from "./page-comment.ts";
import { commentsTable, commentThreadsTable } from "./page-comments-table.ts";
import type { PageNotFound } from "./page-store.ts";
import { PageStore } from "./page-store.ts";

export class ThreadNotFound extends Schema.TaggedError<
  ThreadNotFound,
  { readonly brand: unique symbol }
>()("ThreadNotFound", { threadId: Schema.String }) {}

/** A comment thread as stored: no one's work on it. */
export interface StoredThread {
  readonly id: ThreadId;
  readonly pageId: PageId;
  readonly anchor: CommentAnchor;
  /** Oldest first; the first one opened the thread. */
  readonly comments: Arr.NonEmptyReadonlyArray<Comment>;
  readonly status: ThreadStatus;
}

type ThreadRow = typeof commentThreadsTable.$inferSelect;

type CommentRow = typeof commentsTable.$inferSelect;

const authorColumns = (author: CommentAuthor) =>
  CommentAuthor.match(author, {
    Person: () => ({ agentId: null, agentName: null }),
    Agent: ({ agentId, agentName }) => ({ agentId, agentName }),
  });

const commentOf = (row: CommentRow) =>
  new Comment({
    id: CommentId.make(row.id),
    author:
      row.agentId === null
        ? CommentAuthor.cases.Person.make({})
        : CommentAuthor.cases.Agent.make({
            agentId: AgentId.make(row.agentId),
            agentName: row.agentName ?? "",
          }),
    text: row.text,
    at: DateTime.makeUnsafe(row.at),
  });

/** The rows of one thread in the API's shape. Only this service writes them, so a bad row is a defect. */
const threadOf = (thread: ThreadRow, comments: ReadonlyArray<CommentRow>): StoredThread => {
  const all = comments.map(commentOf);

  if (!Arr.isReadonlyArrayNonEmpty(all)) {
    throw new Error(`Comment thread ${thread.id} has no comments`);
  }

  return {
    id: ThreadId.make(thread.id),
    pageId: PageId.make(thread.pageId),
    anchor: { quote: thread.quote, prefix: thread.prefix, suffix: thread.suffix },
    comments: all,
    status:
      thread.resolvedAt === null
        ? ThreadStatus.cases.Open.make({})
        : ThreadStatus.cases.Resolved.make({ at: DateTime.makeUnsafe(thread.resolvedAt) }),
  };
};

/**
 * Comment threads on Pages, in `plugin_web_comment_threads` and
 * `plugin_web_comments`. A thread sits on a passage of its Page (see
 * `CommentAnchor`) and stays when the Page or the passage is gone. Every
 * change is announced as `ChangedComments` on `changes`.
 */
export class PageComments extends Context.Service<
  PageComments,
  {
    /** The Page's threads, open and resolved, oldest first. */
    readonly threads: (pageId: PageId) => Effect.Effect<ReadonlyArray<StoredThread>, PageNotFound>;
    readonly thread: (id: ThreadId) => Effect.Effect<StoredThread, ThreadNotFound>;
    /** Starts a thread on a passage of the Page with its first comment. */
    readonly open: (
      pageId: PageId,
      thread: {
        readonly anchor: CommentAnchor;
        readonly text: string;
        readonly author: CommentAuthor;
      },
    ) => Effect.Effect<StoredThread, PageNotFound>;
    /** Adds a comment at the end of the thread and makes it Open. */
    readonly reply: (
      id: ThreadId,
      reply: { readonly text: string; readonly author: CommentAuthor },
    ) => Effect.Effect<StoredThread, ThreadNotFound>;
    /** Marks the thread Resolved; a resolved thread keeps the time it was first resolved. */
    readonly resolve: (id: ThreadId) => Effect.Effect<StoredThread, ThreadNotFound>;
    readonly reopen: (id: ThreadId) => Effect.Effect<StoredThread, ThreadNotFound>;
    /** Announces a change to the Page's threads that the database does not hold, such as who is replying. */
    readonly announce: (pageId: PageId) => Effect.Effect<void>;
    /** `ChangedComments` after every change to a thread. */
    readonly changes: Stream.Stream<WorkspaceEvent>;
  }
>()("@caw/plugin-web/PageComments") {
  static readonly layer = Layer.effect(
    PageComments,
    Effect.gen(function* () {
      const db = yield* SqliteDrizzle.makeWithDefaults();
      const pages = yield* PageStore;
      const random = yield* SecureRandom.SecureRandom;
      const feed = yield* PubSub.unbounded<WorkspaceEvent>();
      // Reading a thread's last position and inserting the next one must not interleave.
      const writing = yield* Semaphore.make(1);

      const newId = Effect.map(random.ulid, (id) => id.toLowerCase());
      const nowMillis = Effect.map(DateTime.now, DateTime.toEpochMillis);

      const announce = (pageId: PageId) =>
        PubSub.publish(feed, WorkspaceEvent.cases.ChangedComments.make({ pageId })).pipe(
          Effect.andThen(Effect.void),
        );

      const commentsOf = (threadId: string) =>
        db
          .select()
          .from(commentsTable)
          .where(eq(commentsTable.threadId, threadId))
          .orderBy(asc(commentsTable.position))
          .pipe(Effect.orDie);

      const thread = Effect.fn("PageComments.thread")(function* (id: ThreadId) {
        const rows = yield* db
          .select()
          .from(commentThreadsTable)
          .where(eq(commentThreadsTable.id, id))
          .pipe(Effect.orDie);

        const row = yield* Effect.fromOption(Arr.head(rows)).pipe(
          Effect.mapError(() => new ThreadNotFound({ threadId: id })),
        );

        return threadOf(row, yield* commentsOf(row.id));
      });

      const threads = Effect.fn("PageComments.threads")(function* (pageId: PageId) {
        yield* pages.pathOf(pageId);

        const rows = yield* db
          .select()
          .from(commentThreadsTable)
          .where(eq(commentThreadsTable.pageId, pageId))
          .orderBy(asc(commentThreadsTable.createdAt), asc(commentThreadsTable.id))
          .pipe(Effect.orDie);

        return yield* Effect.forEach(rows, (row) =>
          Effect.map(commentsOf(row.id), (comments) => threadOf(row, comments)),
        );
      });

      /** Appends a comment to an existing thread; the caller holds `writing`. */
      const append = Effect.fn("PageComments.append")(function* (
        threadId: string,
        text: string,
        author: CommentAuthor,
      ) {
        const [last] = yield* db
          .select({ position: max(commentsTable.position) })
          .from(commentsTable)
          .where(eq(commentsTable.threadId, threadId))
          .pipe(Effect.orDie);

        const id = yield* newId;
        const at = yield* nowMillis;

        yield* db
          .insert(commentsTable)
          .values({
            id,
            threadId,
            position: Option.getOrElse(Option.fromNullishOr(last?.position), () => 0) + 1,
            ...authorColumns(author),
            text,
            at,
          })
          .pipe(Effect.orDie);
      });

      const open = Effect.fn("PageComments.open")(function* (
        pageId: PageId,
        opened: {
          readonly anchor: CommentAnchor;
          readonly text: string;
          readonly author: CommentAuthor;
        },
      ) {
        yield* pages.pathOf(pageId);

        const id = ThreadId.make(yield* newId);
        const createdAt = yield* nowMillis;

        yield* db
          .insert(commentThreadsTable)
          .values({
            id,
            pageId,
            quote: opened.anchor.quote,
            prefix: opened.anchor.prefix,
            suffix: opened.anchor.suffix,
            resolvedAt: null,
            createdAt,
          })
          .pipe(Effect.orDie);
        yield* append(id, opened.text, opened.author);
        yield* announce(pageId);

        // The thread was written a moment ago.
        return yield* Effect.orDie(thread(id));
      }, writing.withPermits(1));

      /** Sets when the thread was resolved, or null to reopen it, and announces it. */
      const setResolved = (id: ThreadId, resolvedAt: (current: StoredThread) => number | null) =>
        Effect.gen(function* () {
          const current = yield* thread(id);

          yield* db
            .update(commentThreadsTable)
            .set({ resolvedAt: resolvedAt(current) })
            .where(eq(commentThreadsTable.id, id))
            .pipe(Effect.orDie);
          yield* announce(current.pageId);

          return yield* thread(id);
        });

      const reply = Effect.fn("PageComments.reply")(function* (
        id: ThreadId,
        added: { readonly text: string; readonly author: CommentAuthor },
      ) {
        yield* thread(id);
        yield* append(id, added.text, added.author);

        return yield* setResolved(id, () => null);
      }, writing.withPermits(1));

      const resolve = Effect.fn("PageComments.resolve")(function* (id: ThreadId) {
        const now = yield* nowMillis;

        return yield* setResolved(id, (current) =>
          ThreadStatus.match(current.status, {
            Open: () => now,
            Resolved: ({ at }) => DateTime.toEpochMillis(at),
          }),
        );
      }, writing.withPermits(1));

      const reopen = Effect.fn("PageComments.reopen")(function* (id: ThreadId) {
        return yield* setResolved(id, () => null);
      }, writing.withPermits(1));

      return {
        threads,
        thread,
        open,
        reply,
        resolve,
        reopen,
        announce,
        changes: Stream.fromPubSub(feed),
      };
    }),
  );
}
