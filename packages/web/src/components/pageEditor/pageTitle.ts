import type { Node } from "@milkdown/kit/prose/model";
import type { Selection } from "@milkdown/kit/prose/state";
import { Plugin, PluginKey, TextSelection } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";
import { Decoration, DecorationSet } from "@milkdown/kit/prose/view";
import { $prose } from "@milkdown/kit/utils";

/*
 * A Page's title is its first `# ` heading. These are the editor's parts that know it: the
 * title's placeholder, putting the caret in the title, and telling when the person leaves it.
 */

export type PlaceholderLabels = Readonly<{ title: string; body: string }>;

const isTitle = (node: Node | null): node is Node =>
  node !== null && node.type.name === "heading" && node.attrs["level"] === 1;

const isEmptyParagraph = (node: Node | null) =>
  node !== null && node.type.name === "paragraph" && node.content.size === 0;

/** The empty blocks that show a placeholder, by their position in `doc`. */
export const placeholdersIn = (
  doc: Node,
): ReadonlyArray<Readonly<{ at: number; size: number; kind: keyof PlaceholderLabels }>> => {
  const first = doc.firstChild;

  if (doc.childCount === 1 && isEmptyParagraph(first) && first !== null) {
    return [{ at: 0, size: first.nodeSize, kind: "body" }];
  }

  if (!isTitle(first)) {
    return [];
  }

  const title =
    first.content.size === 0 ? [{ at: 0, size: first.nodeSize, kind: "title" as const }] : [];

  const body = doc.childCount === 2 ? doc.child(1) : null;

  return body !== null && isEmptyParagraph(body)
    ? [...title, { at: first.nodeSize, size: body.nodeSize, kind: "body" as const }]
    : title;
};

const placeholderKey = new PluginKey("caw-page-placeholders");

/**
 * "Untitled" in an empty title and the writing hint in an empty body. Crepe's placeholder
 * shows only in the block holding the caret, so a draft's empty title, with the caret in it,
 * would show the writing hint instead. Uses Crepe's `crepe-placeholder` class for the look.
 */
export const pagePlaceholders = (labels: () => PlaceholderLabels) =>
  $prose(
    () =>
      new Plugin({
        key: placeholderKey,
        props: {
          decorations: (state) =>
            DecorationSet.create(
              state.doc,
              placeholdersIn(state.doc).map(({ at, size, kind }) =>
                Decoration.node(at, at + size, {
                  class: "crepe-placeholder",
                  "data-placeholder": labels()[kind],
                }),
              ),
            ),
        },
      }),
  );

/** Draws the placeholders again, after their labels changed. */
export const redrawPlaceholders = (view: EditorView): void => {
  view.dispatch(view.state.tr.setMeta(placeholderKey, true).setMeta("addToHistory", false));
};

/** Whether the whole selection is inside the title. */
export const isInTitle = (selection: Selection): boolean =>
  isTitle(selection.$from.doc.firstChild) &&
  selection.$from.depth > 0 &&
  selection.$to.depth > 0 &&
  selection.$from.index(0) === 0 &&
  selection.$to.index(0) === 0;

/** Focuses `view` with the caret at the end of the title, when the Page starts with one. */
export const focusTitle = (view: EditorView): void => {
  const first = view.state.doc.firstChild;

  if (!isTitle(first)) {
    return;
  }

  const end = 1 + first.content.size;
  view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, end)));
  view.focus();
};

/**
 * Calls `onLeave` when the person leaves the title: the selection moves out of it (Enter,
 * an arrow key, a click in the body) or the editor loses focus to something else on the
 * page while the selection is in it. Switching to another window keeps the focus where it
 * was, so it is not leaving: `document.hasFocus()` is false then.
 */
export const leavingTitle = (onLeave: () => void) =>
  $prose(
    () =>
      new Plugin({
        key: new PluginKey("caw-page-leaving-title"),
        view: () => ({
          update: (view, previous) => {
            if (isInTitle(previous.selection) && !isInTitle(view.state.selection)) {
              onLeave();
            }
          },
        }),
        props: {
          handleDOMEvents: {
            blur: (view) => {
              if (document.hasFocus() && isInTitle(view.state.selection)) {
                onLeave();
              }

              return false;
            },
          },
        },
      }),
  );
