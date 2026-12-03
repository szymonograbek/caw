// oxlint-disable-next-line import/no-unassigned-import -- SAFETY: a stylesheet import only registers its CSS with Vite; it exports nothing to assign.
import "./crepe-theme.css";
import * as stylex from "@stylexjs/stylex";
import { CrepeBuilder } from "@milkdown/crepe/builder";
import { blockEdit } from "@milkdown/crepe/feature/block-edit";
import { codeMirror } from "@milkdown/crepe/feature/code-mirror";
import { cursor } from "@milkdown/crepe/feature/cursor";
import { linkTooltip } from "@milkdown/crepe/feature/link-tooltip";
import { listItem } from "@milkdown/crepe/feature/list-item";
import { placeholder, placeholderConfig } from "@milkdown/crepe/feature/placeholder";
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
import { className } from "../class-name.ts";
import { color, font, size, space } from "../tokens.stylex.ts";
import type { EditorMarkdown } from "./editor-markdown.ts";
import { editorMarkdown } from "./editor-markdown.ts";
import type { MarkdownSource } from "./markdown-source.ts";
import type { Highlight } from "./highlights.ts";
import { highlightPlugin, selectedAnchor, showHighlights } from "./highlights.ts";
import { mentionMenu } from "./mention-menu.ts";
import type { MentionAgent } from "./mentions.ts";
import type { TextAnchor } from "./text-anchor.ts";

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

const headingStyle = (level: number) => {
  if (level <= 2) {
    return styles.headingLarge;
  }

  if (level === 3) {
    return styles.headingMedium;
  }

  return styles.headingSmall;
};

/** What the editor shows people who cannot see it, or have not written anything yet. */
export type EditorLabels = Readonly<{ label: string; placeholder: string }>;

/** A speech bubble, drawn like Crepe's own toolbar icons. */
const commentIcon = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 5h14v10H10l-5 4z"/></svg>`;

/** A Crepe editor showing one Page. */
export type PageEditorSession = Readonly<{
  /** Shows `markdown` instead of what the editor holds, keeping the cursor where it was. */
  replace: (markdown: string) => void;
  relabel: (labels: EditorLabels) => void;
  /** Marks `highlights` in the text instead of the ones marked now. */
  highlight: (highlights: ReadonlyArray<Highlight>) => void;
  destroy: () => void;
}>;

/** The loaded text and its blocks, and the Markdown last reported for what is on screen. */
type Loaded = { source: MarkdownSource; text: string };

const documentAttributes = (labels: EditorLabels) => ({
  class: className(styles.document),
  role: "textbox",
  "aria-multiline": "true",
  "aria-label": labels.label,
});

/**
 * Creates a Crepe editor in `root` that shows `markdown`, and calls `onChange`
 * with the Page's Markdown after each of the person's edits. Text it is given
 * through `replace` is not an edit. Settles once the editor is on screen.
 */
export const openPageEditor = (
  config: Readonly<{
    root: HTMLElement;
    markdown: string;
    labels: EditorLabels;
    agents: () => ReadonlyArray<MentionAgent>;
    /** Names the toolbar's Comment action, which the toolbar reads once. */
    commentLabel: string;
    onChange: (markdown: string) => void;
    /** The person asked to comment on the text they selected. */
    onRequestComment: (anchor: TextAnchor) => void;
    onSelectHighlight: (id: string) => void;
    onPlaceHighlights: (missing: ReadonlyArray<string>) => void;
  }>,
): Promise<PageEditorSession> => {
  const crepe = new CrepeBuilder({ root: config.root, defaultValue: config.markdown });
  // Set once the editor exists: the editor's parser and serializer, and what it loaded.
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

  // Mod-Alt-m is the shortcut Google Docs and Word comment with.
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
    .addFeature(codeMirror)
    .addFeature(placeholder, { text: config.labels.placeholder, mode: "doc" });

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
    .use(mentionMenu(config.agents))
    .use(highlightPlugin({ onSelect: config.onSelectHighlight, onPlace: config.onPlaceHighlights }))
    .use(commentKey);

  return crepe.create().then((editor) =>
    editor.action((ctx) => {
      const markdown = editorMarkdown(ctx);
      const view = ctx.get(editorViewCtx);
      const source = markdown.load(config.markdown, view.state.doc);
      maybeMarkdown = Option.some(markdown);
      loaded = { source, text: markdown.markdownOf(source, view.state.doc) };

      return {
        replace: (text: string) => {
          const { state } = view;
          const doc = ctx.get(parserCtx)(text);

          const transaction = state.tr
            .replace(0, state.doc.content.size, new Slice(doc.content, 0, 0))
            // Caw's text is not the person's edit, so Undo does not take it back.
            .setMeta("addToHistory", false);

          const anchor = Math.min(state.selection.anchor, transaction.doc.content.size);
          transaction.setSelection(Selection.near(transaction.doc.resolve(anchor)));

          const next = markdown.load(text, transaction.doc);
          loaded = { source: next, text: markdown.markdownOf(next, transaction.doc) };
          view.dispatch(transaction);
        },
        highlight: (highlights: ReadonlyArray<Highlight>) => showHighlights(view, highlights),
        relabel: (labels: EditorLabels) => {
          ctx.update(placeholderConfig.key, (current) => ({
            ...current,
            text: labels.placeholder,
          }));
          view.setProps({ attributes: documentAttributes(labels) });
        },
        destroy: () => {
          void crepe.destroy();
        },
      };
    }),
  );
};
