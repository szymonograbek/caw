// oxlint-disable-next-line import/no-unassigned-import -- SAFETY: a stylesheet import only registers its CSS with Vite; it exports nothing to assign.
import "./crepeTheme.css";
import * as stylex from "@stylexjs/stylex";
import { CrepeBuilder } from "@milkdown/crepe/builder";
import { blockEdit } from "@milkdown/crepe/feature/block-edit";
import { codeMirror } from "@milkdown/crepe/feature/code-mirror";
import { cursor } from "@milkdown/crepe/feature/cursor";
import { linkTooltip } from "@milkdown/crepe/feature/link-tooltip";
import { listItem } from "@milkdown/crepe/feature/list-item";
import { table } from "@milkdown/crepe/feature/table";
import { toolbar } from "@milkdown/crepe/feature/toolbar";
import { editorViewCtx, editorViewOptionsCtx, parserCtx } from "@milkdown/kit/core";
import { headingAttr, linkAttr } from "@milkdown/kit/preset/commonmark";
import { keymap } from "@milkdown/kit/prose/keymap";
import { Slice } from "@milkdown/kit/prose/model";
import { Plugin, PluginKey, Selection } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";
import { $prose } from "@milkdown/kit/utils";
import { Option } from "effect";
import { className } from "../className.ts";
import { color, font, mainArea, size, space } from "../tokens.stylex.ts";
import type { EditorMarkdown } from "./editorMarkdown.ts";
import { editorMarkdown } from "./editorMarkdown.ts";
import type { MarkdownSource } from "./markdownSource.ts";
import type { EditorOpening } from "./MarkdownEditor.ts";
import type { Highlight } from "./highlights.ts";
import { highlightPlugin, selectedAnchor, showHighlights } from "./highlights.ts";
import { mentionMenu } from "./mentionMenu.ts";
import type { MentionAgent } from "./mentions.ts";
import {
  bodyBelowTitle,
  focusTitle,
  leavingTitle,
  pagePlaceholders,
  redrawPlaceholders,
} from "./pageTitle.ts";
import type { TextAnchor } from "./textAnchor.ts";

const styles = stylex.create({
  document: {
    outline: "none",
    paddingBlock: space.sm,
    paddingInline: space.none,
    color: color.text,
    fontFamily: font.sans,
    fontSize: font.sizeMd,
    lineHeight: font.lineBody,
    overflowWrap: "anywhere",
    minHeight: size.editorMinHeight,
  },
  heading: {
    fontFamily: font.sans,
    fontWeight: font.weightSemibold,
    lineHeight: font.lineTight,
  },
  title: {
    color: color.text,
    fontSize: { default: font.sizeDisplay, [mainArea.narrow]: font.sizeXxl },
    fontWeight: font.weightBold,
    letterSpacing: font.trackingDisplay,
    lineHeight: font.lineDisplay,
    textWrap: "balance",
    marginBottom: space.md,
    marginTop: {
      default: space.xl,
      // The editor puts its own elements among the blocks (widgets, its drawn caret, the gap
      // cursor), at times before the title, so a plain :first-child moved the title 24px as
      // the caret moved.
      ":nth-child(1 of :not(.ProseMirror-widget, .ProseMirror-gapcursor, .prosemirror-virtual-cursor))":
        space.none,
    },
  },
  headingLarge: {
    fontSize: font.sizeXl,
    marginTop: space.xl,
  },
  headingMedium: {
    fontSize: font.sizeLg,
    marginTop: space.lg,
  },
  headingSmall: {
    fontSize: font.sizeMd,
    marginTop: space.lg,
  },
  link: {
    color: color.text,
    textDecorationColor: { default: color.muted, ":hover": color.text },
    textUnderlineOffset: space.xxs,
  },
});

/** A Page's title is its first `# ` heading, so a level 1 heading looks like a page title. */
const headingStyle = (level: number) => {
  if (level === 1) {
    return styles.title;
  }

  if (level === 2) {
    return styles.headingLarge;
  }

  if (level === 3) {
    return styles.headingMedium;
  }

  return styles.headingSmall;
};

/** The editor's accessible name, the writing hint in an empty body, and an empty title's placeholder. */
export type EditorLabels = Readonly<{
  label: string;
  placeholder: string;
  titlePlaceholder: string;
}>;

const commentIcon = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 5h14v10H10l-5 4z"/></svg>`;

export type PageEditorSession = Readonly<{
  replace: (markdown: string) => void;
  relabel: (labels: EditorLabels) => void;
  highlight: (highlights: ReadonlyArray<Highlight>) => void;
  destroy: () => void;
}>;

type Loaded = { source: MarkdownSource; text: string };

const documentAttributes = (labels: EditorLabels) => ({
  class: className(styles.document),
  role: "textbox",
  "aria-multiline": "true",
  "aria-label": labels.label,
});

export const openPageEditor = (
  config: Readonly<{
    root: HTMLElement;
    markdown: string;
    labels: EditorLabels;
    opening: EditorOpening;
    agents: () => ReadonlyArray<MentionAgent>;
    commentLabel: string;
    onChange: (markdown: string) => void;
    onRequestComment: (anchor: TextAnchor) => void;
    onSelectHighlight: (id: string) => void;
    onHoverHighlight: (id: string) => void;
    onLeaveHighlight: (id: string) => void;
    onPlaceHighlights: (missing: ReadonlyArray<string>) => void;
    onLeaveTitle: () => void;
  }>,
): Promise<PageEditorSession> => {
  const crepe = new CrepeBuilder({ root: config.root, defaultValue: config.markdown });
  let labels = config.labels;
  let maybeMarkdown = Option.none<EditorMarkdown>();
  let loaded: Loaded = { source: { blocks: [], trailing: "" }, text: config.markdown };

  const reportChanges = $prose(
    () =>
      new Plugin({
        key: new PluginKey("caw-page-markdown"),
        view: () => ({
          update: (view, previous) => {
            if (Option.isNone(maybeMarkdown) || view.state.doc.eq(previous.doc)) {
              return;
            }

            const text = maybeMarkdown.value.markdownOf(loaded.source, view.state.doc);

            if (text !== loaded.text) {
              loaded = { source: loaded.source, text };
              config.onChange(text);
            }
          },
        }),
      }),
  );

  const requestComment = (view: EditorView) =>
    Option.match(selectedAnchor(view.state), {
      onNone: () => false,
      onSome: (anchor) => {
        config.onRequestComment(anchor);

        return true;
      },
    });

  const commentKey = $prose(() =>
    keymap({ "Mod-Alt-m": (_, __, view) => view !== undefined && requestComment(view) }),
  );

  crepe
    .addFeature(cursor)
    .addFeature(listItem)
    .addFeature(linkTooltip)
    .addFeature(blockEdit)
    .addFeature(toolbar, {
      buildToolbar: (builder) => {
        builder.addGroup("caw-comment", config.commentLabel).addItem("comment", {
          icon: commentIcon,
          label: config.commentLabel,
          ariaKeyshortcuts: "Control+Alt+M Meta+Alt+M",
          active: () => false,
          onRun: (ctx) => {
            requestComment(ctx.get(editorViewCtx));
          },
        });
      },
    })
    .addFeature(table)
    .addFeature(codeMirror);

  crepe.editor
    .config((ctx) => {
      ctx.update(editorViewOptionsCtx, (options) => ({
        ...options,
        attributes: documentAttributes(config.labels),
      }));
      ctx.set(headingAttr.key, (node) => ({
        class: className(styles.heading, headingStyle(Number(node.attrs["level"]))),
      }));
      ctx.set(linkAttr.key, () => ({ class: className(styles.link) }));
    })
    .use(reportChanges)
    .use(pagePlaceholders(() => ({ title: labels.titlePlaceholder, body: labels.placeholder })))
    .use(leavingTitle(config.onLeaveTitle))
    .use(bodyBelowTitle)
    .use(mentionMenu(config.agents))
    .use(
      highlightPlugin({
        onSelect: config.onSelectHighlight,
        onPlace: config.onPlaceHighlights,
        onHover: config.onHoverHighlight,
        onLeave: config.onLeaveHighlight,
      }),
    )
    .use(commentKey);

  return crepe.create().then((editor) =>
    editor.action((ctx) => {
      const markdown = editorMarkdown(ctx);
      const view = ctx.get(editorViewCtx);
      const source = markdown.load(config.markdown, view.state.doc);
      maybeMarkdown = Option.some(markdown);
      loaded = { source, text: markdown.markdownOf(source, view.state.doc) };

      if (config.opening === "InTitle") {
        focusTitle(view);
      }

      return {
        replace: (text: string) => {
          const { state } = view;
          const doc = ctx.get(parserCtx)(text);

          const transaction = state.tr
            .replace(0, state.doc.content.size, new Slice(doc.content, 0, 0))
            .setMeta("addToHistory", false);

          const anchor = Math.min(state.selection.anchor, transaction.doc.content.size);
          transaction.setSelection(Selection.near(transaction.doc.resolve(anchor)));

          const next = markdown.load(text, transaction.doc);
          loaded = { source: next, text: markdown.markdownOf(next, transaction.doc) };
          view.dispatch(transaction);
        },
        highlight: (highlights: ReadonlyArray<Highlight>) => showHighlights(view, highlights),
        relabel: (next: EditorLabels) => {
          labels = next;
          view.setProps({ attributes: documentAttributes(next) });
          redrawPlaceholders(view);
        },
        destroy: () => {
          void crepe.destroy();
        },
      };
    }),
  );
};
