import * as stylex from "@stylexjs/stylex";
import type { Node } from "@milkdown/kit/prose/model";
import type { EditorState } from "@milkdown/kit/prose/state";
import { Plugin, PluginKey } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";
import { Decoration, DecorationSet } from "@milkdown/kit/prose/view";
import { $prose } from "@milkdown/kit/utils";
import { Option, Schema } from "effect";
import { className } from "../class-name.ts";
import { color, size } from "../tokens.stylex.ts";
import { docRangeOf, docText, textRangeOf } from "./doc-text.ts";
import type { TextAnchor, TextRange } from "./text-anchor.ts";
import { anchorAt, findAnchor, TextAnchor as TextAnchorSchema } from "./text-anchor.ts";

const styles = stylex.create({
  highlight: {
    backgroundColor: color.highlight,
    cursor: "pointer",
    borderBottomColor: color.highlightEdge,
    borderBottomStyle: "solid",
    borderBottomWidth: size.focusRing,
  },
  selected: {
    backgroundColor: color.highlightSelected,
  },
});

/** A stretch of the Page to mark, such as the quote of a comment, found by its anchor. */
export const Highlight = Schema.Struct({
  id: Schema.String,
  anchor: TextAnchorSchema,
  emphasis: Schema.Literals(["Normal", "Selected"]),
});

export type Highlight = typeof Highlight.Type;

/** A highlight found in the document, at document positions. */
type Placed = Readonly<{ highlight: Highlight; range: TextRange }>;

/** Where each highlight sits in `doc`, and the ids of those whose quote is gone. */
export const placeHighlights = (doc: Node, highlights: ReadonlyArray<Highlight>) => {
  const text = docText(doc);
  const placed: Array<Placed> = [];
  const missing: Array<string> = [];

  for (const highlight of highlights) {
    Option.match(findAnchor(text.text, highlight.anchor), {
      onNone: () => missing.push(highlight.id),
      onSome: (range) => placed.push({ highlight, range: docRangeOf(text, range) }),
    });
  }

  return { placed, missing };
};

/** The anchor for what `state` has selected, when that is some text. */
export const selectedAnchor = (state: EditorState): Option.Option<TextAnchor> => {
  const text = docText(state.doc);
  const { from, to } = state.selection;

  return anchorAt(text.text, textRangeOf(text, { from, to }));
};

type HighlightState = Readonly<{
  highlights: ReadonlyArray<Highlight>;
  decorations: DecorationSet;
  missing: ReadonlyArray<string>;
}>;

const highlightKey = new PluginKey<HighlightState>("caw-highlights");

const decorate = (doc: Node, highlights: ReadonlyArray<Highlight>): HighlightState => {
  const { placed, missing } = placeHighlights(doc, highlights);

  const decorations = placed.map(({ highlight, range }) =>
    Decoration.inline(
      range.from,
      range.to,
      {
        class: className(styles.highlight, highlight.emphasis === "Selected" && styles.selected),
        "data-highlight": highlight.id,
      },
      { id: highlight.id },
    ),
  );

  return { highlights, decorations: DecorationSet.create(doc, decorations), missing };
};

/** Shows `highlights` instead of the ones the editor marks now. */
export const showHighlights = (view: EditorView, highlights: ReadonlyArray<Highlight>): void => {
  view.dispatch(view.state.tr.setMeta(highlightKey, highlights).setMeta("addToHistory", false));
};

const selectedIdOf = (state: HighlightState | undefined) =>
  state?.highlights.find((highlight) => highlight.emphasis === "Selected")?.id;

/** The id of the shortest highlight at `pos`, the one a click there most likely meant. */
const highlightAt = (state: HighlightState, pos: number): Option.Option<string> => {
  const [shortest] = state.decorations
    .find(pos, pos)
    .toSorted((left, right) => left.to - left.from - (right.to - right.from));

  return Option.flatMap(Option.fromNullishOr(shortest), (decoration) =>
    Schema.decodeUnknownOption(Schema.Struct({ id: Schema.String }))(decoration.spec).pipe(
      Option.map(({ id }) => id),
    ),
  );
};

/**
 * Marks each highlight's quote in the document, found again after every
 * change. `onSelect` gets the id of a highlight the person clicks, and
 * `onPlace` the ids of those whose quote is gone, each time they change.
 * A highlight newly `Selected` scrolls into view.
 */
export const highlightPlugin = (
  config: Readonly<{
    onSelect: (id: string) => void;
    onPlace: (missing: ReadonlyArray<string>) => void;
  }>,
) =>
  $prose(
    () =>
      new Plugin<HighlightState>({
        key: highlightKey,
        state: {
          init: (_, state) => decorate(state.doc, []),
          apply: (transaction, current) => {
            const next: unknown = transaction.getMeta(highlightKey);
            const highlights = Schema.is(Schema.Array(Highlight))(next) ? next : undefined;

            if (highlights === undefined && !transaction.docChanged) {
              return current;
            }

            return decorate(transaction.doc, highlights ?? current.highlights);
          },
        },
        view: () => {
          let reported = "";

          return {
            update: (view, previous) => {
              const state = highlightKey.getState(view.state);

              if (state === undefined) {
                return;
              }

              const missing = state.missing.join("\n");

              if (missing !== reported) {
                reported = missing;
                config.onPlace(state.missing);
              }

              const selectedId = selectedIdOf(state);

              if (
                selectedId === undefined ||
                selectedId === selectedIdOf(highlightKey.getState(previous))
              ) {
                return;
              }

              const target = view.dom.querySelector(`[data-highlight="${CSS.escape(selectedId)}"]`);
              target?.scrollIntoView({ block: "nearest" });
            },
          };
        },
        props: {
          decorations: (state) => highlightKey.getState(state)?.decorations,
          handleClick: (view, pos) => {
            const state = highlightKey.getState(view.state);

            if (state !== undefined) {
              Option.map(highlightAt(state, pos), config.onSelect);
            }

            // The click still places the cursor, so the person can edit the quote.
            return false;
          },
        },
      }),
  );
