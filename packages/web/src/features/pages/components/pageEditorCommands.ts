import { CommentAnchor, CommentThread, ThreadId } from "@caw/plugin-web/page-comment";
import { DraftKey, Page, PageId } from "@caw/plugin-web/page";
import { Duration, Effect, Layer, Option, Schema } from "effect";
import { Command } from "effect/ui";
import { HtmlCommand } from "effect/ui/html";
import { GetPage } from "#queries/GetPage";
import { ListCommentThreads } from "#queries/ListCommentThreads";
import { ListPages } from "#queries/ListPages";
import { ApiError } from "#domain/apiProblem";
import { CawApi } from "../../../services/CawApi.ts";
import type { PageCreation } from "../domain/newPage.ts";
import { createRequest } from "../domain/newPage.ts";
import { ThreadCard } from "./CommentThreadView.ts";
import { NewCommentField } from "./NewCommentView.ts";
import { PageEditorMessage } from "./pageEditorMessage.ts";

const refetchBudget = Duration.seconds(5);

export class SavePage extends Command.Service<SavePage>()("pages/SavePage", {
  args: { pageId: PageId, base: Schema.String, text: Schema.String },
  success: Page,
  error: ApiError,
  writes: (page, { pageId }) => [GetPage.set({ pageId }, page)],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* CawApi;

      return ({ pageId, base, text }) => api.savePage(pageId, { base, text });
    }),
  );
}

/**
 * Creates the Page a draft becomes, with its content, in one request. A draft Caw already made
 * a Page of answers that Page as it is: the editor sees what the Page lacks and saves it as an
 * edit. The new Page has no comment threads yet, so the editor opens on it with nothing to load.
 */
export class CreatePage extends Command.Service<CreatePage>()("pages/CreatePage", {
  args: {
    title: Schema.String,
    parentId: Schema.Option(PageId),
    draft: DraftKey,
    content: Schema.String,
  },
  success: Page,
  error: ApiError,
  writes: (page) => [
    GetPage.set({ pageId: page.id }, page),
    ListCommentThreads.set({ pageId: page.id }, []),
  ],
  invalidates: () => [ListPages],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* CawApi;

      return (creation) => api.createPage(createRequest(creation, creation.content));
    }),
  );
}

/**
 * Asks Caw which Page a reopened draft became, if any. The Page it finds goes into the
 * editor's query, so the editor shows it without loading it again.
 */
export class FindDraftPage extends Command.Service<FindDraftPage>()("pages/FindDraftPage", {
  args: { draft: DraftKey },
  success: Schema.Option(Page),
  error: ApiError,
  writes: (maybePage) =>
    Option.toArray(Option.map(maybePage, (page) => GetPage.set({ pageId: page.id }, page))),
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* CawApi;

      return ({ draft }) => api.draftPage(draft);
    }),
  );
}

export class ReloadPage extends Command.Service<ReloadPage>()("pages/ReloadPage", {
  args: { pageId: PageId },
  invalidates: ({ pageId }) => [GetPage.entry({ pageId })],
}) {
  static readonly layer = this.toLayer(() => Effect.void);
}

export class ReloadCommentThreads extends Command.Service<ReloadCommentThreads>()(
  "pages/ReloadCommentThreads",
  {
    args: { pageId: PageId },
    invalidates: ({ pageId }) => [ListCommentThreads.entry({ pageId })],
  },
) {
  static readonly layer = this.toLayer(() => Effect.void);
}

export class StartThread extends Command.Service<StartThread>()("pages/StartThread", {
  args: { pageId: PageId, anchor: CommentAnchor, text: Schema.NonEmptyString },
  success: CommentThread,
  error: ApiError,
  invalidates: ({ pageId }) => [ListCommentThreads.entry({ pageId })],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* CawApi;

      return ({ pageId, anchor, text }) => api.startThread(pageId, { anchor, text });
    }),
  );
}

export class SendReply extends Command.Service<SendReply>()("pages/SendReply", {
  args: { pageId: PageId, threadId: ThreadId, text: Schema.NonEmptyString },
  success: CommentThread,
  error: ApiError,
  invalidates: ({ pageId }) => [ListCommentThreads.entry({ pageId })],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* CawApi;

      return ({ threadId, text }) => api.reply(threadId, { text });
    }),
  );
}

export class ResolveThread extends Command.Service<ResolveThread>()("pages/ResolveThread", {
  args: { pageId: PageId, threadId: ThreadId },
  success: CommentThread,
  error: ApiError,
  invalidates: ({ pageId }) => [ListCommentThreads.entry({ pageId })],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* CawApi;

      return ({ threadId }) => api.resolveThread(threadId);
    }),
  );
}

export class ReopenThread extends Command.Service<ReopenThread>()("pages/ReopenThread", {
  args: { pageId: PageId, threadId: ThreadId },
  success: CommentThread,
  error: ApiError,
  invalidates: ({ pageId }) => [ListCommentThreads.entry({ pageId })],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* CawApi;

      return ({ threadId }) => api.reopenThread(threadId);
    }),
  );
}

export const savePage = (pageId: PageId, edit: { readonly base: string; readonly text: string }) =>
  SavePage.make({ pageId, base: edit.base, text: edit.text }).pipe(
    Command.match({
      onSuccess: (page) => PageEditorMessage.SucceededSavePage({ page }),
      onFailure: ({ problem }) => PageEditorMessage.FailedSavePage({ problem }),
    }),
  );

export const findDraftPage = (draft: DraftKey) =>
  FindDraftPage.make({ draft }).pipe(
    Command.match({
      onSuccess: (maybePage) => PageEditorMessage.SucceededFindDraftPage({ maybePage }),
      onFailure: ({ problem }) => PageEditorMessage.FailedFindDraftPage({ problem }),
    }),
  );

export const createPage = (creation: PageCreation) =>
  CreatePage.make(creation).pipe(
    Command.match({
      onSuccess: (page) => PageEditorMessage.SucceededCreatePage({ page }),
      onFailure: ({ problem }) => PageEditorMessage.FailedCreatePage({ problem }),
    }),
  );

const scrollTo = (ref: typeof NewCommentField | typeof ThreadCard) =>
  HtmlCommand.ScrollIntoView.make({ ref, options: { block: "nearest" } }).pipe(Command.asNoop);

const focusOn = (ref: typeof NewCommentField | typeof ThreadCard) =>
  HtmlCommand.Focus.make({ ref, options: { preventScroll: true } }).pipe(Command.asNoop);

export const focusNewComment = [scrollTo(NewCommentField), focusOn(NewCommentField)];

/** The pinned thread is the panel's only content, so it needs focus but no scrolling. */
export const focusThread = (threadId: ThreadId) => [focusOn(ThreadCard.at(threadId))];

const statusChanged = (threadId: ThreadId) =>
  Command.match({
    onSuccess: (thread: CommentThread) => PageEditorMessage.SucceededChangeStatus({ thread }),
    onFailure: ({ problem }: ApiError) =>
      PageEditorMessage.FailedChangeStatus({ threadId, problem }),
  });

export const startThread = (pageId: PageId, anchor: CommentAnchor, text: string) =>
  StartThread.make({ pageId, anchor, text }).pipe(
    Command.match({
      onSuccess: (thread) => PageEditorMessage.SucceededStartThread({ thread }),
      onFailure: ({ problem }) => PageEditorMessage.FailedStartThread({ problem }),
    }),
    Command.afterRefetch(refetchBudget),
  );

export const sendReply = (pageId: PageId, threadId: ThreadId, text: string) =>
  SendReply.make({ pageId, threadId, text }).pipe(
    Command.match({
      onSuccess: (thread) => PageEditorMessage.SucceededReply({ thread }),
      onFailure: ({ problem }) => PageEditorMessage.FailedReply({ threadId, problem }),
    }),
    Command.afterRefetch(refetchBudget),
  );

export const resolveThread = (pageId: PageId, threadId: ThreadId) =>
  ResolveThread.make({ pageId, threadId }).pipe(
    statusChanged(threadId),
    Command.afterRefetch(refetchBudget),
  );

export const reopenThread = (pageId: PageId, threadId: ThreadId) =>
  ReopenThread.make({ pageId, threadId }).pipe(
    statusChanged(threadId),
    Command.afterRefetch(refetchBudget),
  );

export const pageEditorCommandsLayer = Layer.mergeAll(
  CreatePage.layer,
  FindDraftPage.layer,
  SavePage.layer,
  ReloadPage.layer,
  ReloadCommentThreads.layer,
  StartThread.layer,
  SendReply.layer,
  ResolveThread.layer,
  ReopenThread.layer,
);
