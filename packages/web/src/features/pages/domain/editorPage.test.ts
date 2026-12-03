import { PageId } from "@caw/plugin-web/page";
import { assert, describe, it } from "@effect/vitest";
import { Match, Option, Schema } from "effect";
import { Router } from "effect/ui";
import { ApiProblem } from "#domain/apiProblem";
import { page as savedAs } from "../../../testing/fixtures.ts";
import type { CreationStep, EditorPage as EditorPageType } from "./editorPage.ts";
import {
  Creation,
  EditorPage,
  OpenedPage,
  createFailed,
  createdPage,
  leftTitle,
  Leaving,
  mustCreateBeforeLeaving,
  openedPage,
  requestedLeave,
  retriedCreate,
  typedDraft,
} from "./editorPage.ts";
import { draftTitle, isBlankDraft } from "./newPage.ts";
import { DraftSave, PageDraft } from "./pageDraft.ts";

const untitled = "Untitled";
const homelab = PageId.make("homelab");
const toPages: Router.Attempt = Router.Attempt.members[0].make({ href: "/pages", replace: false });

/** The draft the editor opens under `maybeParentId`. */
const draft = (maybeParentId: Option.Option<PageId> = Option.none()) => {
  const opened = openedPage(OpenedPage.New({ maybeParentId }));
  assert(EditorPage.guards.New(opened), "a new Page opens as a draft");

  return opened;
};

const typed = (text: string) => typedDraft(draft(), text);

describe("a draft as it opens", () => {
  it("is empty, under the Page it was asked for, and holds nothing back", () => {
    const opened = draft(Option.some(homelab));

    assert.isTrue(isBlankDraft(opened.text));
    assert.deepStrictEqual(opened.maybeParentId, Option.some(homelab));
    assert.isFalse(mustCreateBeforeLeaving(opened));
  });
});

describe("committing a draft", () => {
  it("leaving a named title sends the draft as the Page to create", () => {
    const step = leftTitle(typed("# Homelab\n\n"), untitled);

    assert.deepStrictEqual(
      step.maybeCreate,
      Option.some({ title: "Homelab", parentId: Option.none(), content: "# Homelab\n\n" }),
    );
    assert.isTrue(mustCreateBeforeLeaving(step.page));
  });

  it("leaving an empty title sends nothing", () => {
    assert.deepStrictEqual(leftTitle(typed("# \n\n"), untitled).maybeCreate, Option.none());
  });

  it("leaving the Page with only a body creates it untitled before going", () => {
    const leaving = requestedLeave(typed("# \n\nFind a GPU"), toPages, untitled);

    assert.isTrue(Leaving.$is("Create")(leaving) && leaving.creation.title === untitled);
  });

  it("leaving a blank draft goes at once", () => {
    assert.isTrue(Leaving.$is("Go")(requestedLeave(typed("# \n\n"), toPages, untitled)));
  });
});

describe("a draft the server created", () => {
  const sent = leftTitle(typed("# Homelab\n\n"), untitled).page;

  it("carries on as the saved Page, with what was typed meanwhile still to save", () => {
    const meanwhile = EditorPage.guards.New(sent)
      ? typedDraft(sent, "# Homelab\n\nFind a GPU")
      : sent;

    const created = createdPage(meanwhile, savedAs("# Homelab\n\n", { id: homelab }));

    assert.deepStrictEqual(
      Option.map(created, ({ page }) => page),
      Option.some(
        EditorPage.Saved({
          pageId: homelab,
          draft: PageDraft.Edited({
            base: "# Homelab\n\n",
            text: "# Homelab\n\nFind a GPU",
            save: DraftSave.Waiting(),
          }),
        }),
      ),
    );
  });

  it("a navigation that waited for it goes on once it exists", () => {
    const waiting = requestedLeave(sent, toPages, untitled);

    const created = Leaving.$is("Wait")(waiting)
      ? createdPage(waiting.page, savedAs("# Homelab\n\n", { id: homelab }))
      : Option.none();

    assert.deepStrictEqual(
      Option.flatMap(created, ({ maybeLeaving }) => maybeLeaving),
      Option.some(toPages),
    );
  });
});

/** A draft under `maybeParentId` the server refused with `problem`. */
const refused = (problem: ApiProblem, maybeParentId = Option.some(homelab)) =>
  createFailed(
    leftTitle(typedDraft(draft(maybeParentId), "# Homelab\n\nFind a GPU"), untitled).page,
    problem,
  );

describe("a draft the server refused", () => {
  it("stays refused while the person keeps typing, and lets them leave", () => {
    const failed = refused("Unavailable");

    const typedOn = EditorPage.guards.New(failed)
      ? typedDraft(failed, "# Homelab\n\nMore")
      : failed;

    assert.isTrue(EditorPage.guards.New(typedOn) && Creation.guards.Failed(typedOn.creation));
    assert.isFalse(mustCreateBeforeLeaving(typedOn));
  });

  it("Try again sends it again under the same parent", () => {
    assert.deepStrictEqual(
      Option.map(retriedCreate(refused("Unavailable"), untitled).maybeCreate, (c) => c.parentId),
      Option.some(Option.some(homelab)),
    );
  });

  it("Try again after the person emptied the draft sends nothing", () => {
    const failed = refused("NotFound");
    const emptied = EditorPage.guards.New(failed) ? typedDraft(failed, "#  \n\n") : failed;
    const step = retriedCreate(emptied, untitled);

    assert.deepStrictEqual(step.maybeCreate, Option.none());
    assert.isTrue(EditorPage.guards.New(step.page) && Creation.guards.Writing(step.page.creation));
  });

  it("when its parent is gone, the action creates it at the top level", () => {
    assert.deepStrictEqual(
      Option.map(retriedCreate(refused("NotFound"), untitled).maybeCreate, (c) => c.parentId),
      Option.some(Option.none()),
    );
  });
});

/** What can happen to the editor's Page, in any order. */
const RetriedCreate = Schema.TaggedStruct("RetriedCreate", {});

const Event = Schema.Union([
  Schema.TaggedStruct("Typed", {
    maybeTitle: Schema.Option(Schema.Literals(["", " ", "Homelab", "🌱"])),
    body: Schema.Literals(["", "\n", "Find a GPU"]),
  }),
  Schema.TaggedStruct("LeftTitle", {}),
  Schema.TaggedStruct("RequestedLeave", {}),
  Schema.TaggedStruct("Answered", { createdAs: Schema.Literals(["Sent", "Other"]) }),
  Schema.TaggedStruct("Refused", { problem: ApiProblem }),
  RetriedCreate,
]);

type Event = typeof Event.Type;

const Events = Schema.Array(Event).check(Schema.isMinLength(1), Schema.isMaxLength(40));

/** The editor's Page, and the creates sent that the server has not answered yet. */
interface Run {
  readonly page: EditorPageType;
  readonly unanswered: ReadonlyArray<string>;
  readonly sends: ReadonlyArray<{ readonly before: EditorPageType; readonly content: string }>;
}

const sent = (run: Run, step: CreationStep): Run =>
  Option.match(step.maybeCreate, {
    onNone: () => ({ ...run, page: step.page }),
    onSome: ({ content }) => ({
      page: step.page,
      unanswered: [...run.unanswered, content],
      sends: [...run.sends, { before: run.page, content }],
    }),
  });

const stepRun = (run: Run, event: Event): Run =>
  Match.value(event).pipe(
    Match.tagsExhaustive({
      Typed: ({ maybeTitle, body }) =>
        EditorPage.guards.New(run.page)
          ? {
              ...run,
              page: typedDraft(
                run.page,
                Option.match(maybeTitle, {
                  onNone: () => body,
                  onSome: (title) => `# ${title}\n\n${body}`,
                }),
              ),
            }
          : run,
      LeftTitle: () => sent(run, leftTitle(run.page, untitled)),
      RequestedLeave: () => {
        const leaving = requestedLeave(run.page, toPages, untitled);

        return Match.value(leaving).pipe(
          Match.tagsExhaustive({
            Go: () => run,
            Wait: ({ page }) => ({ ...run, page }),
            Create: ({ page, creation }) => sent(run, { page, maybeCreate: Option.some(creation) }),
          }),
        );
      },
      Answered: ({ createdAs }) => {
        const [content, ...rest] = run.unanswered;

        if (content === undefined) {
          return run;
        }

        const stored = createdAs === "Sent" ? content : "# Homelab\n\n";
        const created = createdPage(run.page, savedAs(stored, { id: homelab }));

        return {
          ...run,
          page: Option.match(created, { onNone: () => run.page, onSome: ({ page }) => page }),
          unanswered: rest,
        };
      },
      Refused: ({ problem }) =>
        run.unanswered.length === 0
          ? run
          : { ...run, page: createFailed(run.page, problem), unanswered: run.unanswered.slice(1) },
      RetriedCreate: () => sent(run, retriedCreate(run.page, untitled)),
    }),
  );

const ran = (events: ReadonlyArray<Event>): Run =>
  events.reduce(stepRun, { page: draft(), unanswered: [], sends: [] });

describe("whatever the person and the server do", () => {
  it.prop(
    "a blank draft is never sent, and every Page sent has a title",
    { events: Events },
    ({ events }) => {
      for (const { before, content } of ran(events).sends) {
        assert.isTrue(EditorPage.guards.New(before) && !isBlankDraft(before.text));
        assert.isTrue(Option.isSome(draftTitle(content)));
      }
    },
    { arbitrary: { seed: 20261203, runs: 2000 } },
  );

  it.prop(
    "a draft is sent at most once at a time, and never once the server created it",
    { events: Events },
    ({ events }) => {
      for (const { before } of ran(events).sends) {
        assert.isTrue(EditorPage.guards.New(before) && !Creation.guards.Creating(before.creation));
      }
    },
    { arbitrary: { seed: 20261203, runs: 2000 } },
  );

  it("Try again while the create is on its way sends nothing more", () => {
    const sending = leftTitle(typed("# Homelab\n\n"), untitled).page;

    const run = stepRun(
      { page: sending, unanswered: ["# Homelab\n\n"], sends: [] },
      RetriedCreate.make({}),
    );

    assert.deepStrictEqual(run.sends, []);
  });
});
