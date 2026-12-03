// @vitest-environment happy-dom
import { assert, it } from "@effect/vitest";
import { CrepeBuilder } from "@milkdown/crepe/builder";
import { editorViewCtx } from "@milkdown/kit/core";
import { TextSelection } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";
import { Effect } from "effect";
import { describe } from "vitest";
import {
  bodyBelowTitle,
  focusTitle,
  isInTitle,
  leavingTitle,
  placeholdersIn,
} from "./pageTitle.ts";

/** An editor on `markdown` that counts how often the person left the title. */
const opened = (markdown: string) =>
  Effect.gen(function* () {
    const left = { count: 0 };

    const editor = yield* Effect.acquireRelease(
      Effect.promise(() => {
        const root = document.createElement("div");
        document.body.append(root);
        const builder = new CrepeBuilder({ root, defaultValue: markdown });
        builder.editor
          .use(
            leavingTitle(() => {
              left.count += 1;
            }),
          )
          .use(bodyBelowTitle);

        return builder.create();
      }),
      (created) => Effect.promise(() => created.destroy()),
    );

    return { view: editor.action((ctx): EditorView => ctx.get(editorViewCtx)), left };
  });

const moveTo = (view: EditorView, at: number) =>
  view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, at)));

describe("placeholders", () => {
  it.effect("an empty title shows the title placeholder, an empty body the hint", () =>
    Effect.gen(function* () {
      const { view: draft } = yield* opened("# \n\n");
      assert.deepStrictEqual(
        placeholdersIn(draft.state.doc).map(({ kind }) => kind),
        ["title"],
      );

      const { view: empty } = yield* opened("");
      assert.deepStrictEqual(
        placeholdersIn(empty.state.doc).map(({ kind }) => kind),
        ["body"],
      );

      const { view: named } = yield* opened("# Homelab\n\n");
      assert.deepStrictEqual(placeholdersIn(named.state.doc), []);

      const { view: written } = yield* opened("# \n\nFind a quiet GPU.");
      assert.deepStrictEqual(
        placeholdersIn(written.state.doc).map(({ kind }) => kind),
        ["title"],
      );
    }),
  );

  it.effect("after Enter in a named title, the empty body below shows the hint", () =>
    Effect.gen(function* () {
      const { view } = yield* opened("# Homelab\n\n");
      const end = 1 + (view.state.doc.firstChild?.content.size ?? 0);
      const paragraph = view.state.schema.nodes["paragraph"];
      assert.isDefined(paragraph);
      // What Enter at the end of a heading does: a paragraph after it.
      view.dispatch(view.state.tr.split(end, 1, [{ type: paragraph }]));

      assert.deepStrictEqual(
        placeholdersIn(view.state.doc).map(({ kind }) => kind),
        ["body"],
      );
    }),
  );
});

describe("the caret in the title", () => {
  it.effect("opening in the title puts the caret at its end", () =>
    Effect.gen(function* () {
      const { view } = yield* opened("# Homelab\n\nBody");
      focusTitle(view);

      assert.isTrue(isInTitle(view.state.selection));
      assert.strictEqual(view.state.selection.from, 1 + "Homelab".length);
    }),
  );

  it.effect("a Page that starts with text has no title to put it in", () =>
    Effect.gen(function* () {
      const { view } = yield* opened("Body first\n\n# Later heading");
      focusTitle(view);

      assert.isFalse(isInTitle(view.state.selection));
    }),
  );
});

describe("leaving the title", () => {
  it.effect("moving the selection into the body leaves it, once", () =>
    Effect.gen(function* () {
      const { view, left } = yield* opened("# Homelab\n\nBody");
      moveTo(view, 2);
      assert.strictEqual(left.count, 0);

      const body = (view.state.doc.firstChild?.nodeSize ?? 0) + 1;
      moveTo(view, body);
      moveTo(view, body + 1);
      assert.strictEqual(left.count, 1);
    }),
  );

  it.effect("typing in the title does not leave it", () =>
    Effect.gen(function* () {
      const { view, left } = yield* opened("# \n\n");
      moveTo(view, 1);
      view.dispatch(view.state.tr.insertText("Homel"));
      view.dispatch(view.state.tr.insertText("ab"));

      assert.strictEqual(left.count, 0);
    }),
  );

  it.effect("losing focus to the page leaves it; switching windows does not", () =>
    Effect.gen(function* () {
      const { view, left } = yield* opened("# Homelab\n\n");
      moveTo(view, 2);

      document.hasFocus = () => false;
      view.dom.dispatchEvent(new FocusEvent("blur"));
      assert.strictEqual(left.count, 0);

      document.hasFocus = () => true;
      view.dom.dispatchEvent(new FocusEvent("blur"));
      // Back to the prototype's own `hasFocus`.
      Reflect.deleteProperty(document, "hasFocus");
      assert.strictEqual(left.count, 1);
    }),
  );
});

/** What the editor does with a key press, as its keydown handlers see it. */
const pressed = (view: EditorView, key: string) =>
  view.someProp("handleKeyDown", (handle) => handle(view, new KeyboardEvent("keydown", { key })));

describe("reaching the body of a Page that is only its title", () => {
  it.effect("ArrowDown starts the body and leaves the title", () =>
    Effect.gen(function* () {
      const { view, left } = yield* opened("# Homelab\n\n");
      moveTo(view, 3);
      view.focus();

      assert.isTrue(pressed(view, "ArrowDown"));
      assert.strictEqual(view.state.doc.childCount, 2);
      assert.isFalse(isInTitle(view.state.selection));
      assert.strictEqual(left.count, 1);
    }),
  );

  it.effect("a Page with a body keeps the editor's own ArrowDown", () =>
    Effect.gen(function* () {
      const { view } = yield* opened("# Homelab\n\nBody");
      moveTo(view, 3);

      assert.isNotTrue(pressed(view, "ArrowDown"));
      assert.strictEqual(view.state.doc.childCount, 2);
    }),
  );
});
