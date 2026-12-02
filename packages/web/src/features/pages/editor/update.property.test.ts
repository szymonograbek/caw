import { PageWork } from "@caw/plugin-web/page";
import { assert, it } from "@effect/vitest";
import { Match, Schema } from "effect";
import { describe } from "vitest";
import { ApiProblem } from "../../../runtime/api-problem.ts";
import { page, pageId } from "../page-fixture.ts";
import { Message } from "./message.ts";
import type { Model } from "./model.ts";
import { Draft, draftText, Mode, PageState } from "./model.ts";
import { init, update } from "./update.ts";

/**
 * What can happen to an open Page, in any order: the person types or pauses,
 * and Caw answers loads and saves, or announces changes, whenever it likes.
 */
const Typed = Schema.TaggedStruct("Typed", { value: Schema.String });

const Event = Schema.Union([
  Typed,
  Schema.TaggedStruct("Paused", {}),
  Schema.TaggedStruct("Loaded", { content: Schema.String }),
  Schema.TaggedStruct("LoadFailed", { problem: ApiProblem }),
  Schema.TaggedStruct("Saved", { content: Schema.String }),
  Schema.TaggedStruct("SaveFailed", { problem: ApiProblem }),
  Schema.TaggedStruct("Changed", {}),
  Schema.TaggedStruct("WorkChanged", { work: PageWork }),
  Schema.TaggedStruct("RetriedSave", {}),
  Schema.TaggedStruct("SwitchedMode", { mode: Mode }),
]);

/**
 * Long sequences, so the orders that matter (type, pause, type again, then an
 * answer) turn up often among the ones that do not.
 */
const Events = Schema.Array(Event).check(Schema.isMinLength(20), Schema.isMaxLength(80));

const isTyping = Schema.is(Typed);

type Event = typeof Event.Type;

const messageOf = (event: Event): Message =>
  Match.value(event).pipe(
    Match.tagsExhaustive({
      Typed: ({ value }) => Message.UpdatedDraft({ value }),
      Paused: () => Message.ElapsedSaveDelay(),
      Loaded: ({ content }) => Message.SucceededLoadPage({ page: page(content) }),
      LoadFailed: ({ problem }) => Message.FailedLoadPage({ pageId, problem }),
      Saved: ({ content }) => Message.SucceededSavePage({ page: page(content) }),
      SaveFailed: ({ problem }) => Message.FailedSavePage({ pageId, problem }),
      Changed: () => Message.ChangedPage(),
      WorkChanged: ({ work }) => Message.ChangedWork({ work }),
      RetriedSave: () => Message.ClickedRetrySave(),
      SwitchedMode: ({ mode }) => Message.ClickedMode({ mode }),
    }),
  );

/** Text on screen that the person typed and Caw does not have yet. */
const maybeUnsavedText = (editor: Model): string | undefined =>
  PageState.match(editor.state, {
    Loading: () => undefined,
    Failed: () => undefined,
    Open: ({ document }) =>
      Draft.match(document.draft, {
        Synced: () => undefined,
        Unsaved: ({ draft }) => draft,
        Saving: ({ sent, draft }) => (draft === sent ? undefined : draft),
        SaveFailed: ({ draft }) => draft,
      }),
  });

const textOf = (editor: Model) =>
  PageState.match(editor.state, {
    Loading: () => "",
    Failed: () => "",
    Open: ({ document }) => draftText(document.draft),
  });

describe("the Page editor", () => {
  it.prop(
    "text the person typed and has not saved is changed only by their own typing",
    { events: Events },
    ({ events: sequence }) => {
      const opened = update(init(pageId).model, Message.SucceededLoadPage({ page: page("") }));

      sequence.reduce<Model>((editor, event) => {
        const message = messageOf(event);
        const next = update(editor, message).model;
        const unsaved = maybeUnsavedText(editor);

        if (unsaved !== undefined && !isTyping(event)) {
          assert.strictEqual(textOf(next), unsaved);
        }

        return next;
      }, opened.model);
    },
    { arbitrary: { seed: 20261202, runs: 1000 } },
  );
});
