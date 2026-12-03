import { assert, describe, it } from "@effect/vitest";
import { Match, Option, Schema } from "effect";
import { ApiProblem } from "#domain/apiProblem";
import {
  DraftSave,
  PageDraft,
  pausedTyping,
  retriedSave,
  saved,
  saveFailed,
  shownText,
  typed,
  editOnLeave,
  waitingText,
} from "./pageDraft.ts";

const Typed = Schema.TaggedStruct("Typed", { value: Schema.String });

const Event = Schema.Union([
  Typed,
  Schema.TaggedStruct("Paused", {}),
  Schema.TaggedStruct("Saved", { content: Schema.String }),
  Schema.TaggedStruct("SaveFailed", { problem: ApiProblem }),
  Schema.TaggedStruct("RetriedSave", {}),
  Schema.TaggedStruct("Changed", { content: Schema.String }),
]);

type Event = typeof Event.Type;

const Events = Schema.Array(Event).check(Schema.isMinLength(20), Schema.isMaxLength(80));

const isTyping = Schema.is(Typed);

interface Editor {
  readonly draft: PageDraft;
  readonly server: string;
}

const step = (editor: Editor, event: Event): Editor =>
  Match.value(event).pipe(
    Match.tagsExhaustive({
      Typed: ({ value }) => ({ ...editor, draft: typed(editor.draft, editor.server, value) }),
      Paused: () => ({ ...editor, draft: pausedTyping(editor.draft).draft }),
      Saved: ({ content }) => ({ draft: saved(editor.draft), server: content }),
      SaveFailed: ({ problem }) => ({ ...editor, draft: saveFailed(editor.draft, problem) }),
      RetriedSave: () => ({ ...editor, draft: retriedSave(editor.draft).draft }),
      Changed: ({ content }) => ({ ...editor, server: content }),
    }),
  );

const maybeUnsavedText = (draft: PageDraft): Option.Option<string> =>
  PageDraft.match(draft, {
    Synced: () => Option.none(),
    Edited: ({ text, save }) =>
      DraftSave.match(save, {
        Waiting: () => Option.some(text),
        Saving: ({ sent }) => (sent === text ? Option.none() : Option.some(text)),
        Failed: () => Option.some(text),
      }),
  });

const request = "Find me a quiet GPU under 2000 PLN.";

describe("the Page draft", () => {
  it.prop(
    "text the person typed and has not saved is changed only by their own typing",
    { events: Events },
    ({ events }) => {
      events.reduce<Editor>(
        (editor, event) => {
          const next = step(editor, event);

          if (!isTyping(event)) {
            Option.map(maybeUnsavedText(editor.draft), (unsaved) =>
              assert.strictEqual(shownText(next.draft, next.server), unsaved),
            );
          }

          return next;
        },
        { draft: PageDraft.Synced(), server: "" },
      );
    },
    { arbitrary: { seed: 20261202, runs: 1000 } },
  );

  it("a pause sends the text with the server text it started from, once", () => {
    const draft = typed(PageDraft.Synced(), "", request);
    const first = pausedTyping(draft);

    assert.deepStrictEqual(first.maybeSave, Option.some({ base: "", text: request }));
    assert.deepStrictEqual(pausedTyping(first.draft).maybeSave, Option.none());
    assert.deepStrictEqual(waitingText(first.draft), Option.none());
  });

  it("text typed during a save is saved next against what was sent", () => {
    const sending = pausedTyping(typed(PageDraft.Synced(), "", request)).draft;
    const later = `${request} Silent fans.`;
    const answered = saved(typed(sending, "", later));

    assert.deepStrictEqual(
      answered,
      PageDraft.Edited({ base: request, text: later, save: DraftSave.Waiting() }),
    );
    assert.deepStrictEqual(waitingText(answered), Option.some(later));
  });

  it("leaving keeps any text Caw does not have yet, and nothing once it is saved", () => {
    const waiting = typed(PageDraft.Synced(), "", request);
    const sending = pausedTyping(waiting).draft;

    assert.deepStrictEqual(editOnLeave(waiting), Option.some({ base: "", text: request }));
    assert.deepStrictEqual(editOnLeave(sending), Option.some({ base: "", text: request }));
    assert.deepStrictEqual(
      editOnLeave(saveFailed(sending, "Unavailable")),
      Option.some({ base: "", text: request }),
    );
    assert.deepStrictEqual(editOnLeave(saved(sending)), Option.none());
  });

  it("leaving during a save sends only what was typed since, against what that save sent", () => {
    const sending = pausedTyping(typed(PageDraft.Synced(), "", request)).draft;
    const later = `${request} Silent fans.`;

    assert.deepStrictEqual(
      editOnLeave(typed(sending, "", later)),
      Option.some({ base: request, text: later }),
    );
  });
});
