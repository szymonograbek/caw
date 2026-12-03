import { PageId } from "@caw/plugin-web/page";
import { assert, describe, it } from "@effect/vitest";
import { Effect, Option, Schema } from "effect";
import { Router } from "effect/ui";
import { Story } from "effect/ui/testing";
import { ApiError } from "#domain/apiProblem";
import { draftKey, page } from "../../../testing/fixtures.ts";
import { Creation, EditorPage, OpenedPage } from "../domain/editorPage.ts";
import { draftTitle, isBlankDraft } from "../domain/newPage.ts";
import { DraftSave, PageDraft } from "../domain/pageDraft.ts";
import { PageEditorNoDeps } from "./PageEditor.ts";
import { CreatePage, FindDraftPage } from "./pageEditorCommands.ts";
import { PageEditorEvents, PageEditorMessage } from "./pageEditorMessage.ts";

const homelab = PageId.make("homelab");
const research = PageId.make("homelab-pc-research");
const named = "# Homelab\n\n";
const written = "# Homelab\n\nFind a quiet GPU";
const toPages: Router.Attempt = Router.Attempt.members[0].make({ href: "/pages", replace: false });
const leaveBlock = 'effect/ui/Router/blocked:"new-page"';

const created = (content: string) => page(content, { id: homelab, title: "Homelab" });

const props = (maybeParentId: Option.Option<PageId> = Option.none()) => ({
  locale: "en" as const,
  initialPage: OpenedPage.New({ draftKey, maybeParentId }),
  mainAgentName: "Caw",
});

const draftEditor = (maybeParentId: Option.Option<PageId> = Option.none()) =>
  Story.make(PageEditorNoDeps, props(maybeParentId)).pipe(
    Effect.map((s) => s.loaded("pages", []).loaded("agents", [])),
  );

const sentCreate =
  (args: Parameters<typeof CreatePage.make>[0]) =>
  (current: {
    readonly pending: ReadonlyArray<{ readonly command: { readonly args: unknown } }>;
  }) =>
    assert.deepStrictEqual(current.pending[0]?.command.args, args);

const unavailable = new ApiError({ problem: "Unavailable", cause: undefined });

/** The created Page as `CreatePage` writes it into the editor's queries. */
const opened =
  <S extends Story.Steps<typeof PageEditorNoDeps>>(content: string) =>
  (s: S): S =>
    s.loaded("page", created(content)).loaded("threads", []);

const isSending = (editorPage: EditorPage) =>
  EditorPage.guards.New(editorPage) && Creation.guards.Creating(editorPage.creation);

const isCreateArgs = Schema.is(Schema.Struct({ content: Schema.String }));

describe("a new Page's draft", () => {
  it.effect("an empty draft sends nothing and lets the person leave", () =>
    Effect.gen(function* () {
      const s = yield* draftEditor();

      s.send(PageEditorMessage.LeftTitle()).expectNone();
      s.send(PageEditorMessage.ChangedMarkdown({ markdown: "# \n\n  " })).expectNone();
      s.send(PageEditorMessage.LeftTitle()).expectNone();
      assert.deepStrictEqual(s.subscriptions, []);
    }),
  );

  it.effect("pressing Enter after the title creates the Page and opens it", () =>
    Effect.gen(function* () {
      const s = yield* draftEditor();

      s.send(PageEditorMessage.ChangedMarkdown({ markdown: "# Homel" })).expectNone();
      assert.deepStrictEqual(s.subscriptions, [leaveBlock]);

      s.send(PageEditorMessage.ChangedMarkdown({ markdown: named }))
        .send(PageEditorMessage.LeftTitle())
        .expectExact(CreatePage)
        .check(
          sentCreate({
            title: "Homelab",
            parentId: Option.none(),
            draft: draftKey,
            content: named,
          }),
        )
        .resolve(CreatePage, created(named))
        .emitted(PageEditorEvents.CreatedPage({ pageId: homelab, maybeLeaving: Option.none() }))
        .pipe(opened(named));
      assert.deepStrictEqual(
        s.model.page,
        EditorPage.Saved({ pageId: homelab, draft: PageDraft.Synced() }),
      );
      assert.deepStrictEqual(s.subscriptions, []);
    }),
  );

  it.effect(
    "moving into the body creates it under its parent, and keeps what is typed meanwhile",
    () =>
      Effect.gen(function* () {
        const s = yield* draftEditor(Option.some(research));

        s.send(PageEditorMessage.ChangedMarkdown({ markdown: named }))
          .send(PageEditorMessage.LeftTitle())
          .check(
            sentCreate({
              title: "Homelab",
              parentId: Option.some(research),
              draft: draftKey,
              content: named,
            }),
          )
          .keepPending(CreatePage)
          .send(PageEditorMessage.ChangedMarkdown({ markdown: written }))
          .send(PageEditorMessage.LeftTitle())
          .expectExact(CreatePage)
          .resolve(CreatePage, created(named))
          .emitted(PageEditorEvents.CreatedPage({ pageId: homelab, maybeLeaving: Option.none() }))
          .pipe(opened(named));
        assert.deepStrictEqual(
          s.model.page,
          EditorPage.Saved({
            pageId: homelab,
            draft: PageDraft.Edited({ base: named, text: written, save: DraftSave.Waiting() }),
          }),
        );
        assert.deepStrictEqual(s.subscriptions, ['autosave:"# Homelab\\n\\nFind a quiet GPU"']);
      }),
  );

  it.effect(
    "leaving with a title not committed yet creates the Page, then hands on the leaving",
    () =>
      Effect.gen(function* () {
        const s = yield* draftEditor();

        s.send(PageEditorMessage.ChangedMarkdown({ markdown: written }))
          .subscription(leaveBlock, PageEditorMessage.RequestedLeave({ attempt: toPages }))
          .expectExact(CreatePage)
          .check(
            sentCreate({
              title: "Homelab",
              parentId: Option.none(),
              draft: draftKey,
              content: written,
            }),
          )
          .resolve(CreatePage, created(written))
          .emitted(
            PageEditorEvents.CreatedPage({ pageId: homelab, maybeLeaving: Option.some(toPages) }),
          )
          .pipe(opened(written));
        assert.deepStrictEqual(s.subscriptions, []);
      }),
  );

  it.effect("leaving a draft with only a body creates it as Untitled", () =>
    Effect.gen(function* () {
      const s = yield* draftEditor();

      s.send(PageEditorMessage.ChangedMarkdown({ markdown: "# \n\nFind a quiet GPU" }))
        .subscription(leaveBlock, PageEditorMessage.RequestedLeave({ attempt: toPages }))
        .check(
          sentCreate({
            title: "Untitled",
            parentId: Option.none(),
            draft: draftKey,
            content: "# Untitled\n\nFind a quiet GPU",
          }),
        )
        .resolve(CreatePage, created("# Untitled\n\nFind a quiet GPU"))
        .emitted(
          PageEditorEvents.CreatedPage({ pageId: homelab, maybeLeaving: Option.some(toPages) }),
        )
        .pipe(opened("# Untitled\n\nFind a quiet GPU"));
    }),
  );

  it.effect("a refused draft says so, keeps its text, and Try again sends it again", () =>
    Effect.gen(function* () {
      const s = yield* draftEditor();

      s.send(PageEditorMessage.ChangedMarkdown({ markdown: named }))
        .send(PageEditorMessage.LeftTitle())
        .fail(CreatePage, unavailable)
        .send(PageEditorMessage.ChangedMarkdown({ markdown: written }));
      assert.deepStrictEqual(
        s.model.page,
        EditorPage.New({
          draftKey,
          maybeParentId: Option.none(),
          text: written,
          creation: Creation.Failed({ problem: "Unavailable" }),
        }),
      );
      // The notice said it is not saved, so leaving does not wait for it.
      assert.deepStrictEqual(s.subscriptions, []);

      s.send(PageEditorMessage.ClickedRetryCreate())
        .expectExact(CreatePage)
        .check(
          sentCreate({
            title: "Homelab",
            parentId: Option.none(),
            draft: draftKey,
            content: written,
          }),
        )
        .resolve(CreatePage, created(written))
        .emitted(PageEditorEvents.CreatedPage({ pageId: homelab, maybeLeaving: Option.none() }))
        .pipe(opened(written));
    }),
  );

  it.effect("leaving while the create is on its way waits for it, then hands on the leaving", () =>
    Effect.gen(function* () {
      const s = yield* draftEditor();

      s.send(PageEditorMessage.ChangedMarkdown({ markdown: named }))
        .send(PageEditorMessage.LeftTitle())
        .keepPending(CreatePage)
        .subscription(leaveBlock, PageEditorMessage.RequestedLeave({ attempt: toPages }))
        .expectExact(CreatePage)
        .resolve(CreatePage, created(named))
        .emitted(
          PageEditorEvents.CreatedPage({ pageId: homelab, maybeLeaving: Option.some(toPages) }),
        )
        .pipe(opened(named));
    }),
  );
});

describe("a draft's address opened again", () => {
  const reopened = Story.make(PageEditorNoDeps, {
    locale: "en",
    initialPage: OpenedPage.Reopened({ draftKey, maybeParentId: Option.none() }),
    mainAgentName: "Caw",
  }).pipe(Effect.map((s) => s.loaded("pages", []).loaded("agents", [])));

  it.effect("goes to the Page the draft became, so a reload lands on it", () =>
    Effect.gen(function* () {
      const s = yield* reopened;

      s.expectExact(FindDraftPage)
        .resolve(FindDraftPage, Option.some(created(written)))
        .emitted(PageEditorEvents.CreatedPage({ pageId: homelab, maybeLeaving: Option.none() }))
        .pipe(opened(written));
      assert.deepStrictEqual(
        s.model.page,
        EditorPage.Saved({ pageId: homelab, draft: PageDraft.Synced() }),
      );
    }),
  );

  it.effect("opens the blank draft when Caw cannot say, as creating it later makes one Page", () =>
    Effect.gen(function* () {
      const s = yield* reopened;

      s.expectExact(FindDraftPage).fail(FindDraftPage, unavailable).expectNone();
      assert.deepStrictEqual(
        s.model.page,
        EditorPage.New({
          draftKey,
          maybeParentId: Option.none(),
          text: "# \n\n",
          creation: Creation.Writing(),
        }),
      );
    }),
  );
});

describe("whatever order the person and the server act in", () => {
  it("a draft is never sent blank, never twice at once, and never after it exists", () => {
    const explored = Story.explore(PageEditorNoDeps, props(), {
      messages: [
        PageEditorMessage.ChangedMarkdown({ markdown: "# \n\n" }),
        PageEditorMessage.ChangedMarkdown({ markdown: "# \n\nFind a quiet GPU" }),
        PageEditorMessage.ChangedMarkdown({ markdown: written }),
        PageEditorMessage.LeftTitle(),
        PageEditorMessage.RequestedLeave({ attempt: toPages }),
        PageEditorMessage.ClickedRetryCreate(),
      ],
      commands: [
        [CreatePage, { success: ({ content }) => [created(content)], error: [unavailable] }],
        [Router.Retry, { success: ["navigated"] }],
      ],
      transition: ({ before, after }) => {
        // A saved Page never turns back into a draft.
        assert.isTrue(!EditorPage.guards.Saved(before.page) || EditorPage.guards.Saved(after.page));

        // Every send starts `Creating`, and only a draft with something in it is sent.
        if (isSending(after.page) && !isSending(before.page)) {
          assert.isTrue(EditorPage.guards.New(after.page) && !isBlankDraft(after.page.text));
        }
      },
      invariant: ({ model, pending }) => {
        const creates = pending.filter(({ command }) => command.name === "pages/CreatePage");

        for (const { command } of creates) {
          assert.isTrue(
            isCreateArgs(command.args) && Option.isSome(draftTitle(command.args.content)),
          );
        }

        assert.isAtMost(creates.length, 1);
        assert.isTrue(creates.length === 0 || EditorPage.guards.New(model.page));
      },
      depth: 5,
    });

    assert.isAbove(explored.states, 1);
  });
});
