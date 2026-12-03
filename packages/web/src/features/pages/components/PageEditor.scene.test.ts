import { PageId, PageWork } from "@caw/plugin-web/page";
import type { PresentAgent } from "@caw/plugin-web/page";
import type { CommentThread } from "@caw/plugin-web/page-comment";
import { ThreadId, ThreadStatus, ThreadWork } from "@caw/plugin-web/page-comment";
import { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { describe, it } from "@effect/vitest";
import { DateTime, Effect, Option } from "effect";
import { Component } from "effect/ui";
import { HtmlCommand } from "effect/ui/html";
import { Collapsible, CollapsibleEvents } from "effect/ui/kit";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { AttachMarkdownEditor, EditorReport } from "#components/pageEditor/MarkdownEditor";
import { ApiError } from "#domain/apiProblem";
import {
  agent,
  agentComment,
  anchor,
  draftKey,
  entry,
  page,
  pageId,
  personComment,
  researcher,
  shopping,
  thread,
  threadId,
} from "../../../testing/fixtures.ts";
import { isOpen } from "../domain/commentThreads.ts";
import { OpenedPage } from "../domain/editorPage.ts";
import { PageEditorNoDeps } from "./PageEditor.ts";
import {
  CreatePage,
  FindDraftPage,
  ReloadCommentThreads,
  ResolveThread,
  SavePage,
  StartThread,
} from "./pageEditorCommands.ts";
import { PageEditorEvents, PageEditorMessage } from "./pageEditorMessage.ts";
import { SaveOnLeave } from "./saveOnLeave.ts";
import { CreateOnLeave } from "./createOnLeave.ts";

const caw = agent("agent-caw", "Caw");

const emptyHint =
  "Write what you need. Mention an agent with @name, or leave it and Caw will find one.";

const emptyRail = "Select text in the page and choose Comment to ask an agent about it.";

const unavailable = new ApiError({ problem: "Unavailable", cause: undefined });

const mentionable = [caw, shopping].map(({ handle, name, description }) => ({
  handle,
  name,
  description,
}));

const highlighted = (threads: ReadonlyArray<CommentThread>) =>
  threads.map((each) => ({ id: each.id, anchor: each.anchor, emphasis: "Normal" as const }));

const editorArgs = (markdown: string) => ({
  markdown,
  opening: "Unfocused" as const,
  agents: mentionable,
  label: "Page content",
  placeholder: emptyHint,
  titlePlaceholder: "Untitled",
  commentLabel: "Comment",
});

const editorMount = (markdown: string, threads: ReadonlyArray<CommentThread> = []) =>
  AttachMarkdownEditor({ ...editorArgs(markdown), highlights: highlighted(threads) });

const editor = (initialPage: OpenedPage = OpenedPage.Existing({ pageId })) =>
  HtmlScene.make(PageEditorNoDeps, { locale: "en", initialPage, mainAgentName: "Caw" });

const nothingToSave = SaveOnLeave({ pageId, maybeEdit: Option.none() });

const withLists = <S extends HtmlScene.Steps<typeof PageEditorNoDeps>>(s: S): S =>
  s.loaded("agents", [caw, shopping]);

const openOn = (
  content: string,
  options: {
    readonly threads?: ReadonlyArray<CommentThread>;
    readonly entries?: ReadonlyArray<ReturnType<typeof entry>>;
    readonly present?: ReadonlyArray<PresentAgent>;
    readonly work?: PageWork;
    readonly parentId?: Option.Option<PageId>;
  } = {},
) =>
  editor().pipe(
    Effect.map((s) =>
      s
        .pipe(withLists)
        .loaded("pages", options.entries ?? [])
        .loaded("threads", options.threads ?? [])
        .loaded(
          "page",
          page(content, {
            present: options.present ?? [],
            work: options.work ?? PageWork.cases.Idle.make({}),
            parentId: options.parentId ?? Option.none(),
          }),
        )
        .expectMount(editorMount(content, (options.threads ?? []).filter(isOpen)))
        .expectMount(nothingToSave),
    ),
  );

const presentAgent = (index: number, name = `Agent ${index}`): PresentAgent => ({
  agentId: AgentId.make(`agent-${index}`),
  agentName: name,
});

const onThisPage = HtmlLocator.role("group", { name: "Agents on this page" });

const threadNamed = (quote: string) =>
  HtmlLocator.role("article", { name: `Comment on “${quote}”` });

const commentsPanel = HtmlLocator.role("region", { name: "Comments" });

const openComments = <S extends HtmlScene.Steps<typeof PageEditorNoDeps>>(s: S): S =>
  s.click(HtmlLocator.role("button", { name: /^(Comments|\d+ comments?)$/ }));

const longName = `Homelab Researcher ${"and Power Budget Analyst ".repeat(8)}`.trim();

describe("a Page", () => {
  it.effect("while it loads, it shows where it sits and a placeholder at the final size", () =>
    Effect.gen(function* () {
      const s = yield* editor();

      s.pipe(withLists)
        .loaded("pages", [
          entry("homelab", "Homelab", Option.none()),
          entry(pageId, "Homelab PC research", Option.some("homelab")),
        ])
        .loaded("threads", [])
        .keepPending("page")
        .expect(HtmlLocator.role("link", { name: "Homelab" }))
        .toHaveAttribute("href", "/pages/homelab")
        .expect(HtmlLocator.role("status", { name: "Loading the page" }))
        .toExist();
    }),
  );

  it.effect("the save status speaks only while edits are not saved yet", () =>
    Effect.gen(function* () {
      const s = yield* openOn("");

      s.expect(Locator.text("Saved"))
        .toBeAbsent()
        .mounted(AttachMarkdownEditor, EditorReport.ChangedMarkdown({ markdown: "Find a GPU." }))
        .expect(Locator.text("Unsaved changes"))
        .toExist()
        .subscription('autosave:"Find a GPU."', PageEditorMessage.ElapsedSaveDelay())
        .expect(Locator.text("Saving…"))
        .toExist()
        .resolve(SavePage, page("Find a GPU."))
        .expect(Locator.text("Saving…"))
        .toBeAbsent()
        .expect(Locator.text("Unsaved changes"))
        .toBeAbsent();
    }),
  );

  it.effect("an edit in the editor marks the text unsaved, and leaving keeps it", () =>
    Effect.gen(function* () {
      const s = yield* openOn("");

      s.mounted(AttachMarkdownEditor, EditorReport.ChangedMarkdown({ markdown: "Find a GPU.\n" }))
        .expect(Locator.text("Unsaved changes"))
        .toExist()
        .expectMount(
          SaveOnLeave({ pageId, maybeEdit: Option.some({ base: "", text: "Find a GPU.\n" }) }),
        )
        .expectMount(editorMount("Find a GPU.\n"));
    }),
  );

  it.effect("a save that failed says so, and offers to save again", () =>
    Effect.gen(function* () {
      const s = yield* openOn("");

      s.mounted(AttachMarkdownEditor, EditorReport.ChangedMarkdown({ markdown: "Find a GPU." }))
        .subscription('autosave:"Find a GPU."', PageEditorMessage.ElapsedSaveDelay())
        .fail(SavePage, unavailable)
        .expect(Locator.text("Not saved"))
        .toExist()
        .expect(HtmlLocator.role("button", { name: "Save again" }))
        .toExist();
    }),
  );

  it.effect(
    "an Agent working on the Page shows in the row with the Comments button, so the text never moves",
    () =>
      Effect.gen(function* () {
        const s = yield* openOn("Find a GPU.", {
          work: PageWork.cases.Working.make({ agentId: shopping.id, agentName: shopping.name }),
        });

        const commentsButton = HtmlLocator.role("button", { name: "Comments" });

        const pageBar = Locator.make("the row holding the Comments button", (root) =>
          Locator.elements(root).filter(
            (node) =>
              Locator.all(node, commentsButton).length > 0 &&
              Locator.all(node, HtmlLocator.role("heading", { name: "Subpages" })).length === 0,
          ),
        );

        s.expect(Locator.text("Shopping is working").pipe(Locator.inside(pageBar))).toExist();
      }),
  );

  it.effect("the path above links each parent, and each subpage is listed with its work", () =>
    Effect.gen(function* () {
      const s = yield* openOn("Find a GPU.", {
        parentId: Option.some(PageId.make("homelab")),
        entries: [
          entry("homelab", "Homelab", Option.none()),
          entry(pageId, "Homelab PC research", Option.some("homelab")),
          entry(
            "gpu",
            "GPU",
            Option.some(pageId),
            PageWork.cases.Working.make({ agentId: shopping.id, agentName: shopping.name }),
          ),
        ],
      });

      s.expect(HtmlLocator.role("navigation", { name: "Where this page sits" }))
        .toExist()
        .expect(HtmlLocator.role("link", { name: "Homelab" }))
        .toHaveAttribute("href", "/pages/homelab")
        .expect(HtmlLocator.role("link", { name: /GPU/ }))
        .toHaveAttribute("href", "/pages/gpu")
        .expect(Locator.text("Shopping is working"))
        .toExist()
        .expect(HtmlLocator.role("link", { name: "Add subpage" }))
        .toHaveAttribute("href", `/pages/new?parent=${pageId}`);
    }),
  );

  it.effect("a Page that does not exist says so, with no editor", () =>
    Effect.gen(function* () {
      const s = yield* editor();

      s.pipe(withLists)
        .loaded("pages", [])
        .loaded("threads", [])
        .loadFailed("page", new ApiError({ problem: "NotFound", cause: undefined }))
        .expect(HtmlLocator.role("heading", { name: "This page did not open" }))
        .toExist()
        .expect(Locator.text("This page does not exist. It may have been moved or removed."))
        .toExist();
    }),
  );
});

/** The editor on a new draft under `pageId`, once the lists it reads have loaded. */
const draftEditor = () =>
  editor(OpenedPage.New({ draftKey, maybeParentId: Option.some(pageId) })).pipe(
    Effect.map((s) =>
      s
        .pipe(withLists)
        .loaded("pages", [
          entry("homelab", "Homelab", Option.none()),
          entry(pageId, "Homelab PC research", Option.some("homelab")),
        ])
        .expectMount(
          AttachMarkdownEditor({
            ...editorArgs("# \n\n"),
            opening: "InTitle",
            highlights: [],
          }),
        )
        .expectMount(CreateOnLeave({ maybeCreate: Option.none() })),
    ),
  );

/** What closing the tab sends for a draft under `pageId`: its text, from `base`. */
const createOnClose = (base: string, text: string, title = "GPU") =>
  CreateOnLeave({
    maybeCreate: Option.some({
      title,
      parentId: Option.some(pageId),
      content: Option.some({ base, text }),
      draft: Option.some(draftKey),
    }),
  });

describe("a new Page's draft", () => {
  it.effect("opens empty in its title, under its parent, with nothing a Page has yet", () =>
    Effect.gen(function* () {
      const s = yield* draftEditor();

      s.expect(HtmlLocator.role("link", { name: "Homelab PC research" }))
        .toHaveAttribute("href", `/pages/${pageId}`)
        .expect(HtmlLocator.role("link", { name: "Add subpage" }))
        .toBeAbsent()
        .expect(HtmlLocator.role("button", { name: /comments?$/i }))
        .toBeAbsent()
        .expect(onThisPage)
        .toBeAbsent()
        .expect(Locator.text("Not saved"))
        .toBeAbsent();
    }),
  );

  it.effect("a draft the server refused says it is not created, and offers to try again", () =>
    Effect.gen(function* () {
      const s = yield* draftEditor();

      s.mounted(AttachMarkdownEditor, EditorReport.ChangedMarkdown({ markdown: "# GPU\n\n" }))
        .expectMount(createOnClose("# GPU\n\n", "# GPU\n\n"))
        .mounted(AttachMarkdownEditor, EditorReport.LeftTitle())
        .fail(CreatePage, unavailable)
        .expect(Locator.text("Not saved"))
        .toExist()
        .expect(HtmlLocator.role("alert"))
        .toHaveText(/This page is not created yet/)
        .click(HtmlLocator.role("button", { name: "Try again" }))
        .expectExact(CreatePage)
        .fail(CreatePage, new ApiError({ problem: "NotFound", cause: undefined }))
        .expect(HtmlLocator.role("alert"))
        .toHaveText(/The page it goes under no longer exists/)
        .expect(HtmlLocator.role("button", { name: "Create it at the top level" }))
        .toExist();
    }),
  );
});

describe("closing the tab on a draft", () => {
  it.effect("sends nothing for an empty draft, and the draft as it stands once written", () =>
    Effect.gen(function* () {
      const s = yield* draftEditor();

      s.mounted(AttachMarkdownEditor, EditorReport.ChangedMarkdown({ markdown: "# GP" }))
        .expectMount(createOnClose("# GP", "# GP", "GP"))
        .mounted(AttachMarkdownEditor, EditorReport.ChangedMarkdown({ markdown: "# \n\n" }))
        .expectMount(CreateOnLeave({ maybeCreate: Option.none() }));
    }),
  );

  it.effect("while the draft is being created, sends what was typed since against it", () =>
    Effect.gen(function* () {
      const s = yield* draftEditor();

      s.mounted(AttachMarkdownEditor, EditorReport.ChangedMarkdown({ markdown: "# GPU\n\n" }))
        .expectMount(createOnClose("# GPU\n\n", "# GPU\n\n"))
        .mounted(AttachMarkdownEditor, EditorReport.LeftTitle())
        .expectExact(CreatePage)
        .keepPending(CreatePage)
        .mounted(
          AttachMarkdownEditor,
          EditorReport.ChangedMarkdown({ markdown: "# GPU\n\nQuiet one" }),
        )
        .expectMount(createOnClose("# GPU\n\n", "# GPU\n\nQuiet one"))
        .fail(CreatePage, unavailable)
        .expectMount(createOnClose("# GPU\n\nQuiet one", "# GPU\n\nQuiet one"));
    }),
  );
});

/** The editor on a draft's address opened again, asking Caw whether it became a Page. */
const reopened = () =>
  editor(OpenedPage.Reopened({ draftKey, maybeParentId: Option.some(pageId) })).pipe(
    Effect.map((s) =>
      s
        .pipe(withLists)
        .loaded("pages", [
          entry("homelab", "Homelab", Option.none()),
          entry(pageId, "Homelab PC research", Option.some("homelab")),
        ])
        .expectExact(FindDraftPage)
        .expect(HtmlLocator.role("status", { name: "Loading the page" }))
        .toExist()
        .expectMount(CreateOnLeave({ maybeCreate: Option.none() })),
    ),
  );

describe("a draft's address opened again", () => {
  it.effect("opens the Page the draft became, and gives it the draft's address", () =>
    Effect.gen(function* () {
      const s = yield* reopened();
      const found = page("# GPU\n\nQuiet one", { id: PageId.make("gpu") });

      s.resolve(FindDraftPage, Option.some(found))
        .emitted(PageEditorEvents.CreatedPage({ pageId: found.id, maybeLeaving: Option.none() }))
        .loaded("page", found)
        .loaded("threads", [])
        .expectMount(editorMount("# GPU\n\nQuiet one", []))
        .expectMount(SaveOnLeave({ pageId: found.id, maybeEdit: Option.none() }));
    }),
  );

  it.effect("opens the empty draft in its title when it became no Page", () =>
    Effect.gen(function* () {
      const s = yield* reopened();

      s.resolve(FindDraftPage, Option.none())
        .expect(HtmlLocator.role("status", { name: "Loading the page" }))
        .toBeAbsent()
        .expectMount(
          AttachMarkdownEditor({ ...editorArgs("# \n\n"), opening: "InTitle", highlights: [] }),
        );
    }),
  );
});

describe("Agents on a Page", () => {
  it.effect(
    "each Agent looking at the Page shows at the top, named for people who cannot see it",
    () =>
      Effect.gen(function* () {
        const s = yield* openOn("Find a GPU.", {
          present: [presentAgent(1, "🐦🐦🐦"), presentAgent(2, longName)],
        });

        s.expect(HtmlLocator.role("img", { name: "🐦🐦🐦 is on this page" }))
          .toExist()
          .expect(HtmlLocator.role("img", { name: `${longName} is on this page` }))
          .toExist();
      }),
  );

  it.effect("with no Agent on the Page, the row keeps no empty place for them", () =>
    Effect.gen(function* () {
      const s = yield* openOn("Find a GPU.", { present: [] });

      s.expect(onThisPage).toBeAbsent();
    }),
  );

  it.effect("past four Agents, the last place counts the rest", () =>
    Effect.gen(function* () {
      const s = yield* openOn("Find a GPU.", {
        present: [1, 2, 3, 4, 5, 6].map((index) => presentAgent(index)),
      });

      s.expect(HtmlLocator.role("img", { name: "Agent 3 is on this page" }))
        .toExist()
        .expect(HtmlLocator.role("img", { name: "Agent 4 is on this page" }))
        .toBeAbsent()
        .expect(HtmlLocator.role("img", { name: "3 more agents are on this page" }))
        .toHaveText("+3");
    }),
  );

  it.effect("four Agents all show, with no count", () =>
    Effect.gen(function* () {
      const s = yield* openOn("Find a GPU.", {
        present: [1, 2, 3, 4].map((index) => presentAgent(index)),
      });

      s.expect(HtmlLocator.role("img", { name: "Agent 4 is on this page" }))
        .toExist()
        .expect(Locator.text("+1"))
        .toBeAbsent();
    }),
  );
});

const resolvedThread = thread({
  status: ThreadStatus.cases.Resolved.make({ at: DateTime.makeUnsafe("2026-12-03T10:00:00Z") }),
});

describe("the comments beside a Page", () => {
  it.effect("with no threads, they say how to start one", () =>
    Effect.gen(function* () {
      const s = yield* openOn("Find a GPU.");

      s.expect(commentsPanel)
        .toBeAbsent()
        .pipe(openComments)
        .expect(commentsPanel)
        .toExist()
        .expect(Locator.text(emptyRail))
        .toExist();
    }),
  );

  it.effect("threads that did not load say so, and load again", () =>
    Effect.gen(function* () {
      const s = yield* editor();

      s.pipe(withLists)
        .loaded("pages", [])
        .loadFailed("threads", unavailable)
        .loaded("page", page("Find a GPU."))
        .expectMount(editorMount("Find a GPU."))
        .expectMount(nothingToSave)
        .pipe(openComments)
        .expect(HtmlLocator.role("alert"))
        .toHaveText(/The comments did not load/)
        .click(HtmlLocator.role("button", { name: "Try again" }))
        .resolve(ReloadCommentThreads, Component.noop)
        .loaded("threads", [])
        .expect(Locator.text(emptyRail))
        .toExist();
    }),
  );

  it.effect("a thread shows its quote, a face for each author, and an Agent replying", () =>
    Effect.gen(function* () {
      const busy = thread({
        comments: [
          personComment("Quiet enough? 🐦"),
          agentComment("Yes, about **11 W** at idle.", "c2", {
            agentId: AgentId.make("agent-long"),
            agentName: longName,
          }),
        ],
        work: ThreadWork.cases.Replying.make(researcher),
      });

      const s = yield* openOn("Find a GPU.", { threads: [busy] });

      s.pipe(openComments)
        .expect(threadNamed(anchor.quote))
        .toExist()
        .expect(HtmlLocator.role("button", { name: anchor.quote }))
        .toExist()
        .expect(HtmlLocator.role("img", { name: "You" }))
        .toHaveText("Y")
        .expect(HtmlLocator.role("img", { name: longName }))
        .toExist()
        .expect(Locator.text("Homelab Researcher is replying…"))
        .toExist()
        .expect(HtmlLocator.role("textbox", { name: "Reply" }))
        .toExist();
    }),
  );

  it.effect("a long quote is cut short in the thread's name, and kept whole on its button", () =>
    Effect.gen(function* () {
      const quote = `${"A very long passage about power budgets. ".repeat(12)}End.`;

      const s = yield* openOn("Find a GPU.", {
        threads: [thread({ anchor: { quote, prefix: "", suffix: "" } })],
      });

      s.pipe(openComments)
        .expect(HtmlLocator.role("article", { name: /^Comment on “A very long passage.*…”$/ }))
        .toExist()
        .expect(HtmlLocator.role("button", { name: quote }))
        .toHaveAttribute("title", quote);
    }),
  );

  it.effect("a thread whose text is gone stays, and says so", () =>
    Effect.gen(function* () {
      const s = yield* openOn("Find a GPU.", { threads: [thread()] });

      s.mounted(AttachMarkdownEditor, EditorReport.PlacedHighlights({ missing: [threadId] }))
        .pipe(openComments)
        .expect(Locator.text("The text this comment was on is gone."))
        .toExist();
    }),
  );

  it.effect("Resolve waits for Caw, then the thread moves under Resolved", () =>
    Effect.gen(function* () {
      const s = yield* openOn("Find a GPU.", { threads: [thread()] });

      s.pipe(openComments)
        .click(HtmlLocator.role("button", { name: "Resolve" }))
        .expect(HtmlLocator.role("button", { name: "Resolving…" }))
        .toHaveAttribute("aria-disabled", "true")
        .resolve(ResolveThread, resolvedThread)
        .loaded("threads", [resolvedThread])
        .expectMount(editorMount("Find a GPU."))
        .expect(threadNamed(anchor.quote))
        .toBeAbsent()
        .expect(HtmlLocator.role("button", { name: "Resolved (1)" }))
        .toHaveAttribute("aria-expanded", "false")
        .childEmit(
          Collapsible,
          "resolved-comments",
          CollapsibleEvents.Toggled({ open: true, reason: "trigger-press" }),
        )
        .expect(HtmlLocator.role("button", { name: "Reopen" }))
        .toExist();
    }),
  );

  it.effect("thirty threads all show, each with its own reply field", () =>
    Effect.gen(function* () {
      const threads = Array.from({ length: 30 }, (_, index) =>
        thread({
          id: ThreadId.make(`thread-${index}`),
          anchor: { quote: `Quote ${index}`, prefix: "", suffix: "" },
          comments: [personComment(`Comment ${index}`, `comment-${index}`)],
        }),
      );

      const s = yield* openOn("Find a GPU.", { threads });

      s.pipe(openComments)
        .expect(threadNamed("Quote 0"))
        .toExist()
        .expect(threadNamed("Quote 29"))
        .toExist()
        .expect(HtmlLocator.role("textbox", { name: "Reply" }))
        .toHaveCount(30);
    }),
  );
});

describe("the comments panel", () => {
  it.effect("hovering a quote shows its thread; clicking pins it, with a close button", () =>
    Effect.gen(function* () {
      const s = yield* openOn("Find a GPU.", { threads: [thread()] });

      s.mounted(AttachMarkdownEditor, EditorReport.HoveredHighlight({ id: threadId }))
        .expect(commentsPanel)
        .toBeAbsent()
        .subscription(`hoverDelay:"${threadId}"`, PageEditorMessage.ElapsedHoverDelay())
        .expectMount(
          AttachMarkdownEditor({
            ...editorArgs("Find a GPU."),
            highlights: [{ id: threadId, anchor, emphasis: "Selected" }],
          }),
        )
        .expect(threadNamed(anchor.quote))
        .toExist()
        .expect(HtmlLocator.role("button", { name: "Close comments" }))
        .toBeAbsent()
        .mounted(AttachMarkdownEditor, EditorReport.SelectedHighlight({ id: threadId }))
        .resolve(HtmlCommand.Focus, { found: true })
        .expect(HtmlLocator.role("button", { name: "All comments" }))
        .toExist()
        .click(HtmlLocator.role("button", { name: "Close comments" }))
        .expectMount(editorMount("Find a GPU.", [thread()]))
        .expect(commentsPanel)
        .toBeAbsent();
    }),
  );

  it.effect("the Comments button counts open threads and says when the list is open", () =>
    Effect.gen(function* () {
      const s = yield* openOn("Find a GPU.", {
        threads: [
          thread(),
          thread({ id: ThreadId.make("thread-2") }),
          thread({ id: ThreadId.make("thread-3"), status: resolvedThread.status }),
        ],
      });

      s.expect(HtmlLocator.role("button", { name: "2 comments" }))
        .toHaveAttribute("aria-expanded", "false")
        .click(HtmlLocator.role("button", { name: "2 comments" }))
        .expect(HtmlLocator.role("button", { name: "2 comments" }))
        .toHaveAttribute("aria-expanded", "true")
        .expect(HtmlLocator.role("button", { name: "Resolved (1)" }))
        .toExist();
    }),
  );
});

describe("a new comment", () => {
  it.effect("opens on the selected quote, and is sent once it has text", () =>
    Effect.gen(function* () {
      const s = yield* openOn("Find a GPU.");

      s.mounted(AttachMarkdownEditor, EditorReport.RequestedComment({ anchor }))
        .resolve(HtmlCommand.ScrollIntoView, { found: true })
        .resolve(HtmlCommand.Focus, { found: true })
        .expect(HtmlLocator.role("article", { name: "New comment" }))
        .toExist()
        .expect(HtmlLocator.role("button", { name: "Comment" }))
        .toHaveAttribute("aria-disabled", "true")
        .type(
          HtmlLocator.role("textbox", { name: "Comment on the selected text" }),
          "Quiet enough?",
        )
        .click(HtmlLocator.role("button", { name: "Comment" }))
        .expect(Locator.text("Sending…"))
        .toExist()
        .resolve(StartThread, thread())
        .loaded("threads", [thread()])
        .expectMount(
          AttachMarkdownEditor({
            ...editorArgs("Find a GPU."),
            highlights: [{ id: threadId, anchor, emphasis: "Selected" }],
          }),
        )
        .expect(HtmlLocator.role("article", { name: "New comment" }))
        .toBeAbsent()
        .expect(threadNamed(anchor.quote))
        .toExist();
    }),
  );

  it.effect("a comment that was not sent says so and keeps its text", () =>
    Effect.gen(function* () {
      const s = yield* openOn("Find a GPU.");

      s.mounted(AttachMarkdownEditor, EditorReport.RequestedComment({ anchor }))
        .resolve(HtmlCommand.ScrollIntoView, { found: true })
        .resolve(HtmlCommand.Focus, { found: true })
        .type(
          HtmlLocator.role("textbox", { name: "Comment on the selected text" }),
          "Quiet enough?",
        )
        .click(HtmlLocator.role("button", { name: "Comment" }))
        .fail(StartThread, unavailable)
        .expect(HtmlLocator.role("alert"))
        .toHaveText(/Your comment was not sent/)
        .expect(HtmlLocator.role("textbox", { name: "Comment on the selected text" }))
        .toHaveValue("Quiet enough?");
    }),
  );
});
