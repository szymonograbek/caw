import { ThreadId, ThreadStatus, ThreadWork } from "@caw/plugin-web/page-comment";
import { assert, describe, it } from "@effect/vitest";
import { DateTime, Effect, Option } from "effect";
import { Component } from "effect/ui";
import { HtmlCommand } from "effect/ui/html";
import { Story } from "effect/ui/testing";
import { ApiError } from "#domain/apiProblem";
import {
  agent,
  anchor,
  page,
  pageId,
  personComment,
  researcher,
  shopping,
  thread,
  threadId,
} from "../../../testing/fixtures.ts";
import { NewComment, Send, StatusChange } from "../domain/commentDrafts.ts";
import { DraftSave, PageDraft } from "../domain/pageDraft.ts";
import { PageEditorNoDeps } from "./PageEditor.ts";
import {
  ReloadCommentThreads,
  ReloadPage,
  ReopenThread,
  ResolveThread,
  SavePage,
  SendReply,
  StartThread,
} from "./pageEditorCommands.ts";
import { PageEditorEvents, PageEditorMessage } from "./pageEditorMessage.ts";

const caw = agent("agent-caw", "Caw");

const request = "Find me a quiet GPU under 2000 PLN.";

const agentText = "## Candidates\n\n- RTX 4060";

const question = "Is this one quiet enough for the living room?";

const unavailable = new ApiError({ problem: "Unavailable", cause: undefined });

const editor = () => Story.make(PageEditorNoDeps, { locale: "en", pageId, mainAgentName: "Caw" });

const openOn = (content: string, threads = [thread()]) =>
  editor().pipe(
    Effect.map((s) =>
      s
        .loaded("page", page(content))
        .loaded("threads", threads)
        .loaded("pages", [])
        .loaded("agents", [caw, shopping])
        .loaded("mainAgent", caw),
    ),
  );

const resolvedThread = thread({
  status: ThreadStatus.cases.Resolved.make({ at: DateTime.makeUnsafe("2026-12-03T10:00:00Z") }),
});

const resolveFocus = <S extends Story.Steps<typeof PageEditorNoDeps>>(s: S): S =>
  s
    .resolve(HtmlCommand.ScrollIntoView, { found: true })
    .resolve(HtmlCommand.Focus, { found: true });

type SentArgs =
  | Parameters<typeof SavePage.make>[0]
  | Parameters<typeof ReloadPage.make>[0]
  | Parameters<typeof StartThread.make>[0]
  | Parameters<typeof SendReply.make>[0]
  | Parameters<typeof ResolveThread.make>[0];

const sentWith =
  (args: SentArgs) =>
  (current: {
    readonly pending: ReadonlyArray<{ readonly command: { readonly args: unknown } }>;
  }) =>
    assert.deepStrictEqual(current.pending[0]?.command.args, args);

const paused = <S extends Story.Steps<typeof PageEditorNoDeps>>(s: S): S =>
  s.subscription(s.subscriptions[0] ?? "autosave", PageEditorMessage.ElapsedSaveDelay());

describe("opening a Page", () => {
  it.effect("a Page that did not load can be loaded again", () =>
    Effect.gen(function* () {
      const s = yield* editor();

      s.loadFailed("page", unavailable)
        .loaded("threads", [])
        .loaded("pages", [])
        .loaded("agents", [])
        .loaded("mainAgent", caw)
        .send(PageEditorMessage.ClickedRetryLoad())
        .expectExact(ReloadPage)
        .check(sentWith({ pageId }))
        .resolve(ReloadPage, Component.noop)
        .loaded("page", page(request));
    }),
  );
});

describe("autosave", () => {
  it.effect(
    "typing waits for a pause, then saves the text with the server text it started from",
    () =>
      Effect.gen(function* () {
        const s = yield* openOn("");

        s.send(PageEditorMessage.ChangedMarkdown({ markdown: "Find" })).expectNone();
        assert.deepStrictEqual(s.subscriptions, ['autosave:"Find"']);
        s.send(PageEditorMessage.ChangedMarkdown({ markdown: request })).expectNone();
        assert.deepStrictEqual(s.subscriptions, [`autosave:"${request}"`]);
        assert.deepStrictEqual(
          s.model.draft,
          PageDraft.Edited({ base: "", text: request, save: DraftSave.Waiting() }),
        );

        s.pipe(paused)
          .expectExact(SavePage)
          .check(sentWith({ pageId, base: "", text: request }))
          .resolve(SavePage, page(request));
        assert.deepStrictEqual(s.model.draft, PageDraft.Synced());
        assert.deepStrictEqual(s.subscriptions, []);
      }),
  );

  it.effect("when nothing changed since the save left, the merged Page shows", () =>
    Effect.gen(function* () {
      const merged = `${request}\n\n${agentText}`;
      const s = yield* openOn("");

      s.send(PageEditorMessage.ChangedMarkdown({ markdown: request }))
        .pipe(paused)
        .resolve(SavePage, page(merged));
      assert.deepStrictEqual(s.model.draft, PageDraft.Synced());
    }),
  );

  it.effect(
    "when the person typed on during the save, their text stays and its base becomes what was sent",
    () =>
      Effect.gen(function* () {
        const later = `${request} Silent fans.`;
        const s = yield* openOn("");

        s.send(PageEditorMessage.ChangedMarkdown({ markdown: request }))
          .pipe(paused)
          .keepPending(SavePage)
          .send(PageEditorMessage.ChangedMarkdown({ markdown: later }))
          .resolve(SavePage, page(`${request}\n\n${agentText}`));
        assert.deepStrictEqual(
          s.model.draft,
          PageDraft.Edited({ base: request, text: later, save: DraftSave.Waiting() }),
        );

        s.pipe(paused)
          .expectExact(SavePage)
          .check(sentWith({ pageId, base: request, text: later }))
          .fail(SavePage, unavailable);
      }),
  );

  it.effect("a failed save keeps the text and saves it again on retry", () =>
    Effect.gen(function* () {
      const s = yield* openOn("");

      s.send(PageEditorMessage.ChangedMarkdown({ markdown: request }))
        .pipe(paused)
        .fail(SavePage, unavailable);
      assert.deepStrictEqual(
        s.model.draft,
        PageDraft.Edited({
          base: "",
          text: request,
          save: DraftSave.Failed({ problem: "Unavailable" }),
        }),
      );
      assert.deepStrictEqual(s.subscriptions, []);

      s.send(PageEditorMessage.ClickedRetrySave())
        .expectExact(SavePage)
        .check(sentWith({ pageId, base: "", text: request }))
        .resolve(SavePage, page(request));
    }),
  );

  it.effect("text typed that matches the Page again is not saved", () =>
    Effect.gen(function* () {
      const s = yield* openOn(request);

      s.send(PageEditorMessage.ChangedMarkdown({ markdown: request })).expectNone();
      assert.deepStrictEqual(s.model.draft, PageDraft.Synced());
      assert.deepStrictEqual(s.subscriptions, []);
    }),
  );
});

describe("comments on the Page", () => {
  it.effect("Comment on selected text opens a new comment on that quote and focuses it", () =>
    Effect.gen(function* () {
      const s = yield* openOn(request, []);

      s.send(PageEditorMessage.RequestedComment({ anchor }))
        .expectExact(HtmlCommand.ScrollIntoView, HtmlCommand.Focus)
        .pipe(resolveFocus);
      assert.deepStrictEqual(
        s.model.newComment,
        NewComment.Open({ anchor, text: "", send: Send.Writing() }),
      );
    }),
  );

  it.effect(
    "clicking a quote in the text picks its thread, and quotes that are gone are noted",
    () =>
      Effect.gen(function* () {
        const s = yield* openOn(request);

        s.send(PageEditorMessage.ClickedHighlight({ threadId }))
          .expectExact(HtmlCommand.ScrollIntoView, HtmlCommand.Focus)
          .pipe(resolveFocus)
          .send(PageEditorMessage.PlacedHighlights({ detached: [threadId] }));
        assert.deepStrictEqual(s.model.maybeSelected, Option.some(threadId));
        assert.deepStrictEqual(s.model.detached, [threadId]);
      }),
  );

  it.effect("threads that did not load can be loaded again", () =>
    Effect.gen(function* () {
      const s = yield* editor();

      s.loaded("page", page(request))
        .loadFailed("threads", unavailable)
        .loaded("pages", [])
        .loaded("agents", [])
        .loaded("mainAgent", caw)
        .send(PageEditorMessage.ClickedRetryLoadThreads())
        .expectExact(ReloadCommentThreads)
        .check(sentWith({ pageId }))
        .resolve(ReloadCommentThreads, Component.noop)
        .loaded("threads", []);
    }),
  );
});

describe("starting a thread", () => {
  it.effect("the comment goes with its quote, and the new thread is the one in view", () =>
    Effect.gen(function* () {
      const s = yield* openOn(request, []);

      s.send(PageEditorMessage.RequestedComment({ anchor }))
        .pipe(resolveFocus)
        .send(PageEditorMessage.UpdatedComment({ value: `  ${question}  ` }))
        .send(PageEditorMessage.SubmittedComment())
        .expectExact(StartThread)
        .check(sentWith({ pageId, anchor, text: question }))
        .resolve(StartThread, thread())
        .loaded("threads", [thread()]);
      assert.deepStrictEqual(s.model.newComment, NewComment.Closed());
      assert.deepStrictEqual(s.model.maybeSelected, Option.some(threadId));
    }),
  );

  it.effect("an empty comment is not sent", () =>
    Effect.gen(function* () {
      const s = yield* openOn(request, []);

      s.send(PageEditorMessage.RequestedComment({ anchor }))
        .pipe(resolveFocus)
        .send(PageEditorMessage.UpdatedComment({ value: "  \n " }))
        .send(PageEditorMessage.SubmittedComment())
        .expectNone();
    }),
  );

  it.effect("a comment that was not sent keeps its text, and can be sent again", () =>
    Effect.gen(function* () {
      const s = yield* openOn(request, []);

      s.send(PageEditorMessage.RequestedComment({ anchor }))
        .pipe(resolveFocus)
        .send(PageEditorMessage.UpdatedComment({ value: question }))
        .send(PageEditorMessage.SubmittedComment())
        .fail(StartThread, unavailable);
      assert.deepStrictEqual(
        s.model.newComment,
        NewComment.Open({ anchor, text: question, send: Send.Failed({ problem: "Unavailable" }) }),
      );

      s.send(PageEditorMessage.SubmittedComment())
        .expectExact(StartThread)
        .check(sentWith({ pageId, anchor, text: question }))
        .resolve(StartThread, thread())
        .loaded("threads", [thread()]);
    }),
  );

  it.effect("new text selected while writing moves the comment there; while sending it waits", () =>
    Effect.gen(function* () {
      const other = { quote: "ThinkCentre M720q", prefix: "a used Lenovo ", suffix: " Tiny" };
      const s = yield* openOn(request, []);

      s.send(PageEditorMessage.RequestedComment({ anchor }))
        .pipe(resolveFocus)
        .send(PageEditorMessage.UpdatedComment({ value: question }))
        .send(PageEditorMessage.RequestedComment({ anchor: other }))
        .pipe(resolveFocus);
      assert.deepStrictEqual(
        s.model.newComment,
        NewComment.Open({ anchor: other, text: question, send: Send.Writing() }),
      );

      s.send(PageEditorMessage.SubmittedComment()).keepPending(StartThread);
      const sending = s.model.newComment;

      s.send(PageEditorMessage.RequestedComment({ anchor }));
      assert.deepStrictEqual(s.model.newComment, sending);
      s.resolve(StartThread, thread()).loaded("threads", [thread()]);
    }),
  );

  it.effect("Cancel closes the new comment", () =>
    Effect.gen(function* () {
      const s = yield* openOn(request, []);

      s.send(PageEditorMessage.RequestedComment({ anchor }))
        .pipe(resolveFocus)
        .send(PageEditorMessage.ClickedCancelComment());
      assert.deepStrictEqual(s.model.newComment, NewComment.Closed());
    }),
  );
});

describe("a thread", () => {
  it.effect("a reply goes to the thread, and the answer clears it", () =>
    Effect.gen(function* () {
      const replied = thread({
        comments: [personComment(question), personComment("Also: fan noise?", "comment-3")],
        work: ThreadWork.cases.Replying.make(researcher),
      });

      const s = yield* openOn(request);

      s.send(PageEditorMessage.UpdatedReply({ threadId, value: "Also: fan noise?" }))
        .send(PageEditorMessage.SubmittedReply({ threadId }))
        .expectExact(SendReply)
        .check(sentWith({ pageId, threadId, text: "Also: fan noise?" }))
        .resolve(SendReply, replied)
        .loaded("threads", [replied]);
      assert.deepStrictEqual(s.model.replies, []);
    }),
  );

  it.effect("a reply that was not sent keeps its text", () =>
    Effect.gen(function* () {
      const s = yield* openOn(request);

      s.send(PageEditorMessage.UpdatedReply({ threadId, value: "Fan noise?" }))
        .send(PageEditorMessage.SubmittedReply({ threadId }))
        .fail(SendReply, new ApiError({ problem: "Rejected", cause: undefined }));
      assert.deepStrictEqual(s.model.replies, [
        { threadId, text: "Fan noise?", send: Send.Failed({ problem: "Rejected" }) },
      ]);
    }),
  );

  it.effect("Resolve resolves it once, and the resolved thread is no longer the one in view", () =>
    Effect.gen(function* () {
      const s = yield* openOn(request);

      s.send(PageEditorMessage.ClickedThread({ threadId }))
        .send(PageEditorMessage.ClickedResolve({ threadId }))
        .expectExact(ResolveThread)
        .check(sentWith({ pageId, threadId }))
        .keepPending(ResolveThread)
        .send(PageEditorMessage.ClickedResolve({ threadId }))
        .expectExact(ResolveThread)
        .check(sentWith({ pageId, threadId }))
        .resolve(ResolveThread, resolvedThread)
        .loaded("threads", [resolvedThread]);
      assert.deepStrictEqual(s.model.statusChanges, []);
      assert.deepStrictEqual(s.model.maybeSelected, Option.none());
    }),
  );

  it.effect("a resolve that failed says so, and Resolve tries again", () =>
    Effect.gen(function* () {
      const s = yield* openOn(request);

      s.send(PageEditorMessage.ClickedResolve({ threadId })).fail(ResolveThread, unavailable);
      assert.deepStrictEqual(s.model.statusChanges, [
        StatusChange.Failed({ threadId, problem: "Unavailable" }),
      ]);

      s.send(PageEditorMessage.ClickedResolve({ threadId }))
        .expectExact(ResolveThread)
        .check(sentWith({ pageId, threadId }))
        .resolve(ResolveThread, resolvedThread)
        .loaded("threads", [resolvedThread]);
    }),
  );

  it.effect("Reopen opens a resolved thread again", () =>
    Effect.gen(function* () {
      const s = yield* openOn(request, [resolvedThread]);

      s.send(PageEditorMessage.ClickedReopen({ threadId }))
        .expectExact(ReopenThread)
        .check(sentWith({ pageId, threadId }))
        .resolve(ReopenThread, thread())
        .loaded("threads", [thread()]);
      assert.deepStrictEqual(s.model.statusChanges, []);
    }),
  );

  it.effect("clicking a quote in the Page picks its thread and brings it into view", () =>
    Effect.gen(function* () {
      const other = ThreadId.make("thread-2");
      const s = yield* openOn(request);

      s.send(PageEditorMessage.ClickedHighlight({ threadId: other }))
        .expectExact(HtmlCommand.ScrollIntoView, HtmlCommand.Focus)
        .pipe(resolveFocus);
      assert.deepStrictEqual(s.model.maybeSelected, Option.some(other));
    }),
  );
});

describe("around the editor", () => {
  it.effect("Add subpage asks the parent for a new Page under this one", () =>
    Effect.gen(function* () {
      const s = yield* openOn(request);

      s.send(PageEditorMessage.ClickedAddSubpage()).emitted(
        PageEditorEvents.RequestedSubpage({ parentId: pageId }),
      );
    }),
  );
});
