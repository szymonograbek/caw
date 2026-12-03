import * as stylex from "@stylexjs/stylex";
import { Data, Effect, Equivalence, MutableRef, Queue, Schema, Stream } from "effect";
import { Mount } from "effect/ui";
import type { Html } from "effect/ui/html";
import { className } from "../className.ts";
import { color, font, shadow } from "../tokens.stylex.ts";
import { Highlight } from "./highlights.ts";
import { MentionAgent } from "./mentions.ts";
import type { TextAnchor } from "./textAnchor.ts";

const styles = stylex.create({
  host: {
    "--crepe-base-font-size": font.sizeMd,
    "--crepe-color-background": color.transparent,
    "--crepe-color-hover": color.hover,
    "--crepe-color-inline-area": color.raised,
    "--crepe-color-inline-code": color.text,
    "--crepe-color-inverse": color.inverse,
    "--crepe-color-on-background": color.text,
    "--crepe-color-on-inverse": color.onInverse,
    "--crepe-color-on-secondary": color.text,
    "--crepe-color-on-surface": color.text,
    "--crepe-color-on-surface-variant": color.muted,
    "--crepe-color-outline": color.borderStrong,
    "--crepe-color-primary": color.focus,
    "--crepe-color-secondary": color.selected,
    "--crepe-color-selected": color.selected,
    "--crepe-color-surface": color.surface,
    "--crepe-color-surface-low": color.raised,
    "--crepe-font-code": font.mono,
    "--crepe-font-default": font.sans,
    "--crepe-font-title": font.sans,
    "--crepe-shadow-1": shadow.dialog,
    "--crepe-shadow-2": shadow.dialog,
    display: "block",
  },
});

export type EditorReport = Data.TaggedEnum<{
  ChangedMarkdown: { readonly markdown: string };
  RequestedComment: { readonly anchor: TextAnchor };
  SelectedHighlight: { readonly id: string };
  HoveredHighlight: { readonly id: string };
  LeftHighlight: { readonly id: string };
  PlacedHighlights: { readonly missing: ReadonlyArray<string> };
  /** The person left the Page's title: see `leavingTitle`. */
  LeftTitle: {};
}>;

export const EditorReport = Data.taggedEnum<EditorReport>();

/** Where the caret goes when the editor opens; later values are ignored. */
export const EditorOpening = Schema.Literals(["Unfocused", "InTitle"]);

export type EditorOpening = typeof EditorOpening.Type;

const sameHighlights = Schema.toEquivalence(Schema.Array(Highlight));

const sameAgents = Schema.toEquivalence(Schema.Array(MentionAgent));

const sameLabels = Equivalence.Struct({
  label: Equivalence.String,
  placeholder: Equivalence.String,
  titlePlaceholder: Equivalence.String,
});

export const AttachMarkdownEditor = Mount.makeStream(
  "AttachMarkdownEditor",
  {
    args: {
      markdown: Schema.String,
      opening: EditorOpening,
      agents: Schema.Array(MentionAgent),
      label: Schema.String,
      placeholder: Schema.String,
      titlePlaceholder: Schema.String,
      highlights: Schema.Array(Highlight),
      commentLabel: Schema.String,
    },
  },
  (root: HTMLElement, opened, changes) =>
    Stream.callback<EditorReport>(
      Effect.fnUntraced(function* (queue) {
        const { openPageEditor } = yield* Effect.promise(() => import("./crepeSession.ts"));
        const shown = MutableRef.make(opened.markdown);
        const agents = MutableRef.make(opened.agents);

        const session = yield* Effect.acquireRelease(
          Effect.promise(() =>
            openPageEditor({
              root,
              markdown: opened.markdown,
              opening: opened.opening,
              labels: {
                label: opened.label,
                placeholder: opened.placeholder,
                titlePlaceholder: opened.titlePlaceholder,
              },
              agents: () => MutableRef.get(agents),
              commentLabel: opened.commentLabel,
              onChange: (markdown) => {
                MutableRef.set(shown, markdown);
                Queue.offerUnsafe(queue, EditorReport.ChangedMarkdown({ markdown }));
              },
              onRequestComment: (anchor) =>
                Queue.offerUnsafe(queue, EditorReport.RequestedComment({ anchor })),
              onSelectHighlight: (id) =>
                Queue.offerUnsafe(queue, EditorReport.SelectedHighlight({ id })),
              onHoverHighlight: (id) =>
                Queue.offerUnsafe(queue, EditorReport.HoveredHighlight({ id })),
              onLeaveHighlight: (id) =>
                Queue.offerUnsafe(queue, EditorReport.LeftHighlight({ id })),
              onPlaceHighlights: (missing) =>
                Queue.offerUnsafe(queue, EditorReport.PlacedHighlights({ missing })),
              onLeaveTitle: () => Queue.offerUnsafe(queue, EditorReport.LeftTitle()),
            }),
          ),
          (opening) => Effect.sync(() => opening.destroy()),
        );

        const follow = <A>(
          pick: (args: typeof opened) => A,
          same: Equivalence.Equivalence<A>,
          apply: (value: A) => void,
        ) =>
          changes.pipe(
            Stream.map(pick),
            Stream.changesWith(same),
            Stream.runForEach((value) => Effect.sync(() => apply(value))),
            Effect.forkScoped,
          );

        yield* follow(
          ({ markdown }) => markdown,
          Equivalence.String,
          (markdown) => {
            if (markdown !== MutableRef.get(shown)) {
              MutableRef.set(shown, markdown);
              session.replace(markdown);
            }
          },
        );
        yield* follow(
          ({ agents: next }) => next,
          sameAgents,
          (next) => MutableRef.set(agents, next),
        );
        yield* follow(
          ({ label, placeholder, titlePlaceholder }) => ({ label, placeholder, titlePlaceholder }),
          sameLabels,
          (labels) => session.relabel(labels),
        );
        yield* follow(
          ({ highlights }) => highlights,
          sameHighlights,
          (highlights) => session.highlight(highlights),
        );
      }),
    ),
);

export const MarkdownEditor = <M>(
  h: Html.H<M>,
  options: {
    readonly markdown: string;
    readonly opening: EditorOpening;
    readonly agents: ReadonlyArray<MentionAgent>;
    readonly label: string;
    readonly placeholder: string;
    readonly titlePlaceholder: string;
    readonly highlights: ReadonlyArray<Highlight>;
    readonly commentLabel: string;
    readonly onReport: (report: EditorReport) => M;
  },
) =>
  h.div.class(className(styles.host)).onMount(
    AttachMarkdownEditor({
      markdown: options.markdown,
      opening: options.opening,
      agents: options.agents,
      label: options.label,
      placeholder: options.placeholder,
      titlePlaceholder: options.titlePlaceholder,
      highlights: options.highlights,
      commentLabel: options.commentLabel,
    }).pipe(Mount.map(options.onReport)),
  );
