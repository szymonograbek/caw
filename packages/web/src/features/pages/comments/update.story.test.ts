import { PageId } from "@caw/plugin-web/page";
import { ThreadId, ThreadStatus, ThreadWork } from "@caw/plugin-web/page-comment";
import { DateTime, Option } from "effect";
import { Command, given, message, model, story } from "foldkit/story";
import { describe, expect, test } from "vitest";
import { Refresh } from "../../../shared/refresh.ts";
import { pageId } from "../page-fixture.ts";
import {
  agentComment,
  anchor,
  personComment,
  researcher,
  thread,
  threadId,
} from "./comment-fixture.ts";
import {
  FocusComposer,
  FocusThread,
  LoadThreads,
  ReopenThread,
  ResolveThread,
  SendReply,
  StartThread,
} from "./command.ts";
import { Message } from "./message.ts";
import type { Model } from "./model.ts";
import { Composer, Send, StatusChange, Threads } from "./model.ts";
import { changed, clickedHighlight, init, requestedComment, update } from "./update.ts";

const loaded = (threads = [thread()]): Model => ({
  ...init(pageId).model,
  threads: Threads.Loaded({ threads, reload: Refresh.Idle() }),
});

const resolvedThread = thread({
  status: ThreadStatus.cases.Resolved.make({ at: DateTime.makeUnsafe("2026-12-03T10:00:00Z") }),
});

const question = "Is this one quiet enough for the living room?";

const namesOf = (commands: ReadonlyArray<{ readonly name: string }> | undefined) =>
  (commands ?? []).map((command) => command.name);

describe("loading a Page's threads", () => {
  test("the threads show once they load", () => {
    story(
      update,
      given(init(pageId).model),
      message(Message.SucceededLoadThreads({ pageId, threads: [thread()] })),
      model((comments) =>
        expect(comments.threads).toEqual(
          Threads.Loaded({ threads: [thread()], reload: Refresh.Idle() }),
        ),
      ),
    );
  });

  test("threads that did not load can be loaded again", () => {
    story(
      update,
      given(init(pageId).model),
      message(Message.FailedLoadThreads({ pageId, problem: "Unavailable" })),
      model((comments) =>
        expect(comments.threads).toEqual(Threads.Failed({ problem: "Unavailable" })),
      ),
      message(Message.ClickedRetryLoadThreads()),
      Command.expectExact(LoadThreads({ pageId })),
      Command.resolve(LoadThreads, Message.SucceededLoadThreads({ pageId, threads: [] })),
      model((comments) =>
        expect(comments.threads).toEqual(Threads.Loaded({ threads: [], reload: Refresh.Idle() })),
      ),
    );
  });

  test("threads of another Page change nothing", () => {
    story(
      update,
      given(init(pageId).model),
      message(Message.SucceededLoadThreads({ pageId: PageId.make("other"), threads: [] })),
      model((comments) => expect(comments.threads).toEqual(Threads.Loading())),
    );
  });

  test("a change Caw announces reloads them, and one during the load loads once more", () => {
    const answered = thread({ comments: [personComment(question), agentComment("Yes, 11 W.")] });

    const reloading = changed(loaded());

    expect(namesOf(reloading.commands)).toEqual([LoadThreads.name]);
    // A second change while the first load runs starts no load of its own.
    expect(changed(reloading.model).commands).toEqual([]);

    story(
      update,
      given(changed(reloading.model).model),
      message(Message.SucceededLoadThreads({ pageId, threads: [answered] })),
      Command.expectExact(LoadThreads({ pageId })),
      Command.resolve(LoadThreads, Message.SucceededLoadThreads({ pageId, threads: [answered] })),
      model((comments) =>
        expect(comments.threads).toEqual(
          Threads.Loaded({ threads: [answered], reload: Refresh.Idle() }),
        ),
      ),
    );
  });

  test("a reload that fails keeps the threads on screen", () => {
    story(
      update,
      given(changed(loaded()).model),
      message(Message.FailedLoadThreads({ pageId, problem: "Unavailable" })),
      model((comments) =>
        expect(comments.threads).toEqual(
          Threads.Loaded({ threads: [thread()], reload: Refresh.Idle() }),
        ),
      ),
    );
  });
});

describe("starting a thread", () => {
  test("selected text opens the composer on its quote, and the comment goes with the quote", () => {
    story(
      update,
      given(requestedComment(anchor)(loaded([])).model),
      model((comments) =>
        expect(comments.composer).toEqual(
          Composer.Open({ anchor, text: "", send: Send.Writing() }),
        ),
      ),
      message(Message.UpdatedComment({ value: `  ${question}  ` })),
      message(Message.SubmittedComment()),
      Command.expectExact(StartThread({ pageId, anchor, text: question })),
      Command.resolve(StartThread, Message.SucceededStartThread({ thread: thread() })),
      model((comments) => {
        expect(comments.composer).toEqual(Composer.Closed());
        expect(comments.maybeSelected).toEqual(Option.some(threadId));
        expect(comments.threads).toEqual(
          Threads.Loaded({ threads: [thread()], reload: Refresh.Idle() }),
        );
      }),
    );
  });

  test("choosing Comment moves the focus to the composer", () => {
    expect(namesOf(requestedComment(anchor)(loaded([])).commands)).toEqual([FocusComposer.name]);
  });

  test("an empty comment is not sent", () => {
    story(
      update,
      given(requestedComment(anchor)(loaded([])).model),
      message(Message.UpdatedComment({ value: "  \n " })),
      message(Message.SubmittedComment()),
      Command.expectNone(),
    );
  });

  test("a comment that was not sent keeps its text, and can be sent again", () => {
    story(
      update,
      given(requestedComment(anchor)(loaded([])).model),
      message(Message.UpdatedComment({ value: question })),
      message(Message.SubmittedComment()),
      Command.resolve(StartThread, Message.FailedStartThread({ pageId, problem: "Unavailable" })),
      model((comments) =>
        expect(comments.composer).toEqual(
          Composer.Open({ anchor, text: question, send: Send.Failed({ problem: "Unavailable" }) }),
        ),
      ),
      message(Message.SubmittedComment()),
      Command.expectExact(StartThread({ pageId, anchor, text: question })),
      Command.resolve(StartThread, Message.SucceededStartThread({ thread: thread() })),
    );
  });

  test("new text selected while writing moves the comment there; while sending it waits", () => {
    const other = { quote: "ThinkCentre M720q", prefix: "a used Lenovo ", suffix: " Tiny" };
    const opened = requestedComment(anchor)(loaded([])).model;
    const writing = update(opened, Message.UpdatedComment({ value: question })).model;
    const moved = requestedComment(other)(writing).model;

    expect(moved.composer).toEqual(
      Composer.Open({ anchor: other, text: question, send: Send.Writing() }),
    );

    const sending = update(moved, Message.SubmittedComment()).model;

    expect(requestedComment(anchor)(sending).model.composer).toEqual(sending.composer);
  });

  test("Cancel closes the composer", () => {
    story(
      update,
      given(requestedComment(anchor)(loaded([])).model),
      message(Message.ClickedCancelComment()),
      model((comments) => expect(comments.composer).toEqual(Composer.Closed())),
    );
  });
});

describe("a thread", () => {
  test("a reply goes to the thread, and the answer replaces it", () => {
    const replied = thread({
      comments: [personComment(question), personComment("Also: fan noise?", "comment-3")],
      work: ThreadWork.cases.Replying.make(researcher),
    });

    story(
      update,
      given(loaded()),
      message(Message.UpdatedReply({ threadId, value: "Also: fan noise?" })),
      message(Message.SubmittedReply({ threadId })),
      Command.expectExact(SendReply({ threadId, text: "Also: fan noise?" })),
      Command.resolve(SendReply, Message.SucceededReply({ thread: replied })),
      model((comments) => {
        expect(comments.replies).toEqual([]);
        expect(comments.threads).toEqual(
          Threads.Loaded({ threads: [replied], reload: Refresh.Idle() }),
        );
      }),
    );
  });

  test("a reply that was not sent keeps its text", () => {
    story(
      update,
      given(loaded()),
      message(Message.UpdatedReply({ threadId, value: "Fan noise?" })),
      message(Message.SubmittedReply({ threadId })),
      Command.resolve(SendReply, Message.FailedReply({ threadId, problem: "Rejected" })),
      model((comments) =>
        expect(comments.replies).toEqual([
          { threadId, text: "Fan noise?", send: Send.Failed({ problem: "Rejected" }) },
        ]),
      ),
    );
  });

  test("Resolve resolves it once, and the resolved thread is no longer the one in view", () => {
    story(
      update,
      given({ ...loaded(), maybeSelected: Option.some(threadId) }),
      message(Message.ClickedResolve({ threadId })),
      Command.expectExact(ResolveThread({ threadId })),
      Command.resolve(ResolveThread, Message.SucceededChangeStatus({ thread: resolvedThread })),
      model((comments) => {
        expect(comments.statusChanges).toEqual([]);
        expect(comments.maybeSelected).toEqual(Option.none());
        expect(comments.threads).toEqual(
          Threads.Loaded({ threads: [resolvedThread], reload: Refresh.Idle() }),
        );
      }),
    );
  });

  test("Resolve while a resolve is on its way sends nothing more", () => {
    story(
      update,
      given({ ...loaded(), statusChanges: [StatusChange.Resolving({ threadId })] }),
      message(Message.ClickedResolve({ threadId })),
      Command.expectNone(),
    );
  });

  test("a resolve that failed says so, and Resolve tries again", () => {
    story(
      update,
      given(loaded()),
      message(Message.ClickedResolve({ threadId })),
      Command.resolve(
        ResolveThread,
        Message.FailedChangeStatus({ threadId, problem: "Unavailable" }),
      ),
      model((comments) =>
        expect(comments.statusChanges).toEqual([
          StatusChange.Failed({ threadId, problem: "Unavailable" }),
        ]),
      ),
      message(Message.ClickedResolve({ threadId })),
      Command.expectExact(ResolveThread({ threadId })),
      Command.resolve(ResolveThread, Message.SucceededChangeStatus({ thread: resolvedThread })),
    );
  });

  test("Reopen opens a resolved thread again", () => {
    story(
      update,
      given(loaded([resolvedThread])),
      message(Message.ClickedReopen({ threadId })),
      Command.expectExact(ReopenThread({ threadId })),
      Command.resolve(ReopenThread, Message.SucceededChangeStatus({ thread: thread() })),
      model((comments) =>
        expect(comments.threads).toEqual(
          Threads.Loaded({ threads: [thread()], reload: Refresh.Idle() }),
        ),
      ),
    );
  });

  test("clicking its quote in the Page picks it and brings it into view", () => {
    const other = ThreadId.make("thread-2");
    const clicked = clickedHighlight(other)(loaded());

    expect(clicked.model.maybeSelected).toEqual(Option.some(other));
    expect(clicked.commands?.map((command) => command.args)).toEqual([{ threadId: other }]);
    expect(namesOf(clicked.commands)).toEqual([FocusThread.name]);
  });
});
