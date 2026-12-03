import { CawEvent } from "@gloaming/caw-plugin-sdk/events";
import { Caw } from "@gloaming/caw-plugin-sdk/plugin";
import { Effect, Schema, Stream } from "effect";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";
import { DashboardFile } from "./dashboard/dashboard-file.ts";
import { DashboardView } from "./dashboard/dashboard-node.ts";
import { answer, eventStream } from "./http-answers.ts";
import { MainAgent } from "./main-agent.ts";
import { AgentSummary, agentSummary } from "./web-agent.ts";
import {
  DiscardOutcome,
  NewPage,
  Page,
  PageDiscard,
  PageEdit,
  PageEntry,
  PageId,
  WorkspaceEvent,
} from "./workspace/page.ts";
import { CommentReplies } from "./workspace/comment-replies.ts";
import { CommentThread, NewReply, NewThread, ThreadId } from "./workspace/page-comment.ts";
import type { StoredThread, ThreadNotFound } from "./workspace/page-comments.ts";
import { PageComments } from "./workspace/page-comments.ts";
import { PagePresence } from "./workspace/page-presence.ts";
import { PageReview } from "./workspace/page-review.ts";
import type { StoredPage } from "./workspace/page-store.ts";
import { PageStore } from "./workspace/page-store.ts";

const PagePath = Schema.Struct({ id: PageId });

const ThreadPath = Schema.Struct({ threadId: ThreadId });

/** The web workspace's routes: the Main Agent, the Dashboard and Pages. */
export const workspaceRoutes = HttpRouter.addAll(
  Effect.gen(function* () {
    const mainAgent = yield* MainAgent;
    const dashboard = yield* DashboardFile;
    const store = yield* PageStore;
    const review = yield* PageReview;
    const comments = yield* PageComments;
    const replies = yield* CommentReplies;
    const presence = yield* PagePresence;
    const caw = yield* Caw;

    // An Agent added anywhere, such as by the Main Agent during Page review, belongs in the sidebar.
    const agentChanges = caw.events.pipe(
      Stream.filter(CawEvent.$is("AgentCreated")),
      Stream.map(() => WorkspaceEvent.cases.ChangedAgents.make({})),
    );

    const withWork = (page: StoredPage) =>
      Effect.gen(function* () {
        const work = yield* review.workOf(page.id);
        const present = yield* presence.of(page.id);

        return new Page({ ...page, work, present });
      });

    const pageAnswer = (page: StoredPage, status = 200) =>
      Effect.flatMap(withWork(page), (full) =>
        HttpServerResponse.schemaJson(Page)(full, { status }),
      );

    const withReplying = (thread: StoredThread) =>
      Effect.map(replies.workOf(thread.id), (work) => new CommentThread({ ...thread, work }));

    const threadAnswer = (thread: StoredThread, status = 200) =>
      Effect.flatMap(withReplying(thread), (full) =>
        HttpServerResponse.schemaJson(CommentThread)(full, { status }),
      );

    /** A Page with comment threads stays: the threads would lose their Page. */
    const discard = (id: PageId, expected: string) =>
      comments.threads(id).pipe(
        Effect.flatMap((threads) =>
          threads.length > 0
            ? Effect.succeed(DiscardOutcome.cases.Kept.make({}))
            : store.discard(id, expected),
        ),
        Effect.catchTag("PageNotFound", () => Effect.succeed(DiscardOutcome.cases.Gone.make({}))),
      );

    /** `POST /comments/:threadId/<action>` with no body. */
    const threadAction = (
      action: string,
      run: (id: ThreadId) => Effect.Effect<StoredThread, ThreadNotFound>,
    ) =>
      HttpRouter.route(
        "POST",
        `/comments/:threadId/${action}`,
        answer(
          Effect.gen(function* () {
            const { threadId } = yield* HttpRouter.schemaPathParams(ThreadPath);

            const thread = yield* run(threadId);

            return yield* threadAnswer(thread);
          }),
        ),
      );

    return [
      HttpRouter.route(
        "GET",
        "/main",
        answer(
          Effect.flatMap(mainAgent.get, (agent) =>
            HttpServerResponse.schemaJson(AgentSummary)(agentSummary(agent)),
          ),
        ),
      ),
      HttpRouter.route(
        "GET",
        "/dashboard",
        answer(Effect.flatMap(dashboard.view, HttpServerResponse.schemaJson(DashboardView))),
      ),
      HttpRouter.route(
        "GET",
        "/pages",
        answer(
          Effect.gen(function* () {
            const pages = yield* store.list;

            const entries = yield* Effect.forEach(pages, (page) =>
              Effect.map(
                review.workOf(page.id),
                (work) =>
                  new PageEntry({ id: page.id, title: page.title, parentId: page.parentId, work }),
              ),
            );

            return yield* HttpServerResponse.schemaJson(Schema.Array(PageEntry))(entries);
          }),
        ),
      ),
      HttpRouter.route(
        "POST",
        "/pages",
        answer(
          Effect.gen(function* () {
            const body = yield* HttpServerRequest.schemaBodyJson(NewPage);

            const page = yield* store.create(body);

            return yield* pageAnswer(page, 201);
          }),
        ),
      ),
      HttpRouter.route(
        "GET",
        "/pages/:id",
        answer(
          Effect.gen(function* () {
            const { id } = yield* HttpRouter.schemaPathParams(PagePath);

            const page = yield* store.read(id);

            return yield* pageAnswer(page);
          }),
        ),
      ),
      HttpRouter.route(
        "PUT",
        "/pages/:id",
        answer(
          Effect.gen(function* () {
            const { id } = yield* HttpRouter.schemaPathParams(PagePath);
            const edit = yield* HttpServerRequest.schemaBodyJson(PageEdit);

            const page = yield* review.save(id, edit);

            return yield* pageAnswer(page);
          }),
        ),
      ),
      HttpRouter.route(
        "POST",
        "/pages/:id/discard",
        answer(
          Effect.gen(function* () {
            const { id } = yield* HttpRouter.schemaPathParams(PagePath);
            const { expected } = yield* HttpServerRequest.schemaBodyJson(PageDiscard);

            const outcome = yield* discard(id, expected);

            return yield* HttpServerResponse.schemaJson(DiscardOutcome)(outcome);
          }),
        ),
      ),
      HttpRouter.route(
        "GET",
        "/pages/:id/comments",
        answer(
          Effect.gen(function* () {
            const { id } = yield* HttpRouter.schemaPathParams(PagePath);
            const threads = yield* comments.threads(id);
            const full = yield* Effect.forEach(threads, withReplying);

            return yield* HttpServerResponse.schemaJson(Schema.Array(CommentThread))(full);
          }),
        ),
      ),
      HttpRouter.route(
        "POST",
        "/pages/:id/comments",
        answer(
          Effect.gen(function* () {
            const { id } = yield* HttpRouter.schemaPathParams(PagePath);
            const body = yield* HttpServerRequest.schemaBodyJson(NewThread);

            const thread = yield* replies.open(id, body);

            return yield* threadAnswer(thread, 201);
          }),
        ),
      ),
      HttpRouter.route(
        "POST",
        "/comments/:threadId/replies",
        answer(
          Effect.gen(function* () {
            const { threadId } = yield* HttpRouter.schemaPathParams(ThreadPath);
            const body = yield* HttpServerRequest.schemaBodyJson(NewReply);

            const thread = yield* replies.reply(threadId, body);

            return yield* threadAnswer(thread);
          }),
        ),
      ),
      threadAction("resolve", comments.resolve),
      threadAction("reopen", comments.reopen),
      HttpRouter.route(
        "GET",
        "/workspace/stream",
        Effect.succeed(
          eventStream(
            WorkspaceEvent,
            Stream.mergeAll(
              [
                store.changes,
                review.changes,
                comments.changes,
                presence.changes,
                dashboard.changes,
                agentChanges,
              ],
              { concurrency: "unbounded" },
            ),
          ),
        ),
      ),
    ];
  }),
);
