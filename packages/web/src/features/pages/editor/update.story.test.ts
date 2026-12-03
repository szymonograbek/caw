import { PageId, PageWork } from "@caw/plugin-web/page";
import { Interruptible } from "foldkit/command";
import { Command, expectOutMessage, given, message, model, story } from "foldkit/story";
import { describe, expect, test } from "vitest";
import { Refresh } from "../../../shared/refresh.ts";
import { openPage, page, pageId, shopping, syncedPage } from "../page-fixture.ts";
import { Option } from "effect";
import { FocusComposer, FocusThread, LoadThreads } from "../comments/command.ts";
import { anchor, threadId } from "../comments/comment-fixture.ts";
import { Message as CommentsMessage } from "../comments/message.ts";
import { Composer, Send } from "../comments/model.ts";
import { CancelLoadPage, LoadPage, SavePage } from "./command.ts";
import { Message, OutMessage } from "./message.ts";
import { Draft, PageState } from "./model.ts";
import type { Model } from "./model.ts";
import { flush, init, update } from "./update.ts";

const draftOf = (editor: Model) =>
  PageState.match(editor.state, {
    Loading: () => expect.fail("the Page is still loading"),
    Failed: () => expect.fail("the Page failed to load"),
    Open: ({ document }) => document.draft,
  });

/** The Commands `flush` sends, as their names and arguments. */
const sent = (editor: Model) =>
  flush(editor).map((command) => ({ name: command.name, args: command.args }));

const request = "Find me a quiet GPU under 2000 PLN.";

const agentText = "## Candidates\n\n- RTX 4060";

describe("opening a Page", () => {
  test("a Page opens with its content once it loads", () => {
    story(
      update,
      given(init(pageId).model),
      message(Message.SucceededLoadPage({ page: page(request) })),
      model((editor) =>
        expect(draftOf(editor)).toEqual(Draft.Synced({ text: request, reload: Refresh.Idle() })),
      ),
    );
  });

  test("a Page that did not load can be loaded again", () => {
    story(
      update,
      given(init(pageId).model),
      message(Message.FailedLoadPage({ pageId, problem: "Unavailable" })),
      model((editor) => expect(editor.state).toEqual(PageState.Failed({ problem: "Unavailable" }))),
      message(Message.ClickedRetryLoad()),
      Command.expectExact(LoadPage({ pageId })),
      Command.resolve(LoadPage, Message.SucceededLoadPage({ page: page(request) })),
      model((editor) => expect(PageState.guards.Open(editor.state)).toBe(true)),
    );
  });

  test("an answer about another Page changes nothing", () => {
    const other = page("Other text", { id: PageId.make("other-page") });

    story(
      update,
      given(init(pageId).model),
      message(Message.SucceededLoadPage({ page: other })),
      model((editor) => expect(editor.state).toEqual(PageState.Loading())),
    );
  });
});

describe("autosave", () => {
  test("typing waits for a pause, then saves the text with the server text it started from", () => {
    story(
      update,
      given(syncedPage("")),
      message(Message.UpdatedDraft({ value: "Find" })),
      Command.expectNone(),
      message(Message.UpdatedDraft({ value: request })),
      Command.expectNone(),
      model((editor) =>
        expect(draftOf(editor)).toEqual(Draft.Unsaved({ base: "", draft: request })),
      ),
      message(Message.ElapsedSaveDelay()),
      Command.expectExact(SavePage({ pageId, base: "", text: request })),
      Command.resolve(SavePage, Message.SucceededSavePage({ page: page(request) })),
      model((editor) =>
        expect(draftOf(editor)).toEqual(Draft.Synced({ text: request, reload: Refresh.Idle() })),
      ),
    );
  });

  test("when nothing changed since the save left, the merged Page replaces the draft", () => {
    const merged = `${request}\n\n${agentText}`;

    story(
      update,
      given(openPage(Draft.Unsaved({ base: "", draft: request }))),
      message(Message.ElapsedSaveDelay()),
      Command.resolve(SavePage, Message.SucceededSavePage({ page: page(merged) })),
      model((editor) =>
        expect(draftOf(editor)).toEqual(Draft.Synced({ text: merged, reload: Refresh.Idle() })),
      ),
    );
  });

  test("when the person typed on during the save, their text stays and its base becomes what was sent", () => {
    const later = `${request} Silent fans.`;

    story(
      update,
      given(openPage(Draft.Saving({ base: "", sent: request, draft: request }))),
      message(Message.UpdatedDraft({ value: later })),
      message(Message.SucceededSavePage({ page: page(`${request}\n\n${agentText}`) })),
      model((editor) =>
        expect(draftOf(editor)).toEqual(Draft.Unsaved({ base: request, draft: later })),
      ),
      message(Message.ElapsedSaveDelay()),
      Command.expectExact(SavePage({ pageId, base: request, text: later })),
      Command.resolve(SavePage, Message.FailedSavePage({ pageId, problem: "Unavailable" })),
    );
  });

  test("a failed save keeps the text and saves it again on retry", () => {
    story(
      update,
      given(openPage(Draft.Saving({ base: "", sent: request, draft: request }))),
      message(Message.FailedSavePage({ pageId, problem: "Unavailable" })),
      model((editor) =>
        expect(draftOf(editor)).toEqual(
          Draft.SaveFailed({ base: "", draft: request, problem: "Unavailable" }),
        ),
      ),
      message(Message.ClickedRetrySave()),
      Command.expectExact(SavePage({ pageId, base: "", text: request })),
      Command.resolve(SavePage, Message.SucceededSavePage({ page: page(request) })),
    );
  });

  test("leaving a Page sends the text the person has not saved yet", () => {
    expect(sent(openPage(Draft.Unsaved({ base: "", draft: request })))).toEqual([
      { name: "SavePage", args: { pageId, base: "", text: request } },
    ]);
    expect(sent(syncedPage(request))).toEqual([]);
  });
});

describe("changes from Caw", () => {
  test("a Page with nothing waiting reloads when Caw changes it", () => {
    story(
      update,
      given(syncedPage(request)),
      message(Message.ChangedPage()),
      Command.expectExact(LoadPage({ pageId })),
      Command.resolve(LoadPage, Message.SucceededLoadPage({ page: page(agentText) })),
      model((editor) =>
        expect(draftOf(editor)).toEqual(Draft.Synced({ text: agentText, reload: Refresh.Idle() })),
      ),
    );
  });

  test("a change announced during a reload loads once more after it", () => {
    story(
      update,
      given(syncedPage(request)),
      message(Message.ChangedPage()),
      message(Message.ChangedPage()),
      Command.resolve(LoadPage, Message.SucceededLoadPage({ page: page("first") })),
      Command.expectExact(LoadPage({ pageId })),
      Command.resolve(LoadPage, Message.SucceededLoadPage({ page: page(agentText) })),
      model((editor) =>
        expect(draftOf(editor)).toEqual(Draft.Synced({ text: agentText, reload: Refresh.Idle() })),
      ),
    );
  });

  test("a change while the person has unsaved text is left for the next save to merge", () => {
    story(
      update,
      given(openPage(Draft.Unsaved({ base: "", draft: request }))),
      message(Message.ChangedPage()),
      Command.expectNone(),
      model((editor) =>
        expect(draftOf(editor)).toEqual(Draft.Unsaved({ base: "", draft: request })),
      ),
    );
  });

  test("typing during a reload cancels it, so its answer never lands on the person's text", () => {
    story(
      update,
      given(openPage(Draft.Synced({ text: "", reload: Refresh.Running() }))),
      message(Message.UpdatedDraft({ value: request })),
      Command.expectExact(CancelLoadPage(pageId)),
      Command.resolve(
        CancelLoadPage(pageId),
        Message.CompletedCancelLoadPage({ outcome: Interruptible.Outcome.Interrupted() }),
      ),
      message(Message.SucceededLoadPage({ page: page(agentText) })),
      model((editor) =>
        expect(draftOf(editor)).toEqual(Draft.Unsaved({ base: "", draft: request })),
      ),
    );
  });

  test("who works on the Page shows as Caw announces it", () => {
    const working = PageWork.cases.Working.make({ agentId: shopping.id, agentName: shopping.name });

    story(
      update,
      given(syncedPage(request)),
      message(Message.ChangedWork({ work: working })),
      model((editor) =>
        PageState.match(editor.state, {
          Loading: () => expect.fail("still loading"),
          Failed: () => expect.fail("failed"),
          Open: ({ document }) => expect(document.work).toEqual(working),
        }),
      ),
    );
  });
});

const presentOf = (editor: Model) =>
  PageState.match(editor.state, {
    Loading: () => expect.fail("still loading"),
    Failed: () => expect.fail("failed"),
    Open: ({ document }) => document.present,
  });

describe("who is on the Page", () => {
  const present = [{ agentId: shopping.id, agentName: shopping.name }];

  test("the Agents looking at the Page arrive with it, and leave as Caw announces", () => {
    story(
      update,
      given(init(pageId).model),
      message(Message.SucceededLoadPage({ page: page(request, { present }) })),
      model((editor) => expect(presentOf(editor)).toEqual(present)),
      message(Message.ChangedPresence({ present: [] })),
      model((editor) => expect(presentOf(editor)).toEqual([])),
    );
  });

  test("a reload brings who is on the Page now", () => {
    story(
      update,
      given(syncedPage(request)),
      message(Message.ChangedPage()),
      Command.resolve(LoadPage, Message.SucceededLoadPage({ page: page(request, { present }) })),
      model((editor) => expect(presentOf(editor)).toEqual(present)),
    );
  });
});

describe("comments on the Page", () => {
  test("opening a Page loads its text and its comments together", () => {
    expect(init(pageId).commands?.map((command) => command.name)).toEqual([
      LoadPage.name,
      LoadThreads.name,
    ]);
  });

  test("Comment on selected text opens a new comment on that quote", () => {
    story(
      update,
      given(syncedPage(request)),
      message(Message.RequestedComment({ anchor })),
      Command.resolve(FocusComposer, CommentsMessage.CompletedFocusComposer()),
      model((editor) =>
        expect(editor.comments.composer).toEqual(
          Composer.Open({ anchor, text: "", send: Send.Writing() }),
        ),
      ),
    );
  });

  test("clicking a quote in the text picks its thread, and quotes that are gone are noted", () => {
    story(
      update,
      given(syncedPage(request)),
      message(Message.ClickedHighlight({ threadId })),
      Command.resolve(FocusThread, CommentsMessage.CompletedFocusThread()),
      message(Message.PlacedHighlights({ detached: [threadId] })),
      model((editor) => {
        expect(editor.comments.maybeSelected).toEqual(Option.some(threadId));
        expect(editor.comments.detached).toEqual([threadId]);
      }),
    );
  });
});

describe("around the editor", () => {
  test("Add subpage asks the parent for a new Page under this one", () => {
    story(
      update,
      given(syncedPage(request)),
      message(Message.ClickedAddSubpage()),
      expectOutMessage(OutMessage.RequestedSubpage({ parentId: pageId })),
    );
  });
});
