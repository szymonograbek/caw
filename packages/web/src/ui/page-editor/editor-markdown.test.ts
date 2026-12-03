import { assert, it } from "@effect/vitest";
import { CrepeBuilder } from "@milkdown/crepe/builder";
import { blockEdit } from "@milkdown/crepe/feature/block-edit";
import { codeMirror } from "@milkdown/crepe/feature/code-mirror";
import { listItem } from "@milkdown/crepe/feature/list-item";
import { table } from "@milkdown/crepe/feature/table";
import { editorViewCtx, serializerCtx } from "@milkdown/kit/core";
import type { Node } from "@milkdown/kit/prose/model";
import type { EditorView } from "@milkdown/kit/prose/view";
import { Effect, Option } from "effect";
import { describe } from "vitest";
import type { EditorMarkdown } from "./editor-markdown.ts";
import { editorMarkdown } from "./editor-markdown.ts";
import homelab from "./fixtures/homelab-pc-research.md?raw";
import ipad from "./fixtures/ipad-deal.md?raw";

/** Pages two Agents wrote, with the tables, lists, `~` and links Milkdown rewrites. */
const pages = { homelab, ipad };

type Opened = Readonly<{
  markdown: EditorMarkdown;
  view: EditorView;
  serialize: (doc: Node) => string;
}>;

/** A Crepe editor with the features that change the schema or the document, showing `text`. */
const opened = (text: string) =>
  Effect.acquireRelease(
    Effect.promise(() => {
      const root = document.createElement("div");
      document.body.append(root);

      return new CrepeBuilder({ root, defaultValue: text })
        .addFeature(listItem)
        .addFeature(blockEdit)
        .addFeature(table)
        .addFeature(codeMirror)
        .create();
    }),
    (editor) => Effect.promise(() => editor.destroy()),
  ).pipe(
    Effect.map((editor) =>
      editor.action((ctx): Opened => ({
        markdown: editorMarkdown(ctx),
        view: ctx.get(editorViewCtx),
        serialize: ctx.get(serializerCtx),
      })),
    ),
  );

/** The first top-level node that `isTarget` picks, and where it starts. */
const topLevel = (doc: Node, isTarget: (node: Node) => boolean) => {
  let found = Option.none<Readonly<{ node: Node; at: number }>>();
  doc.forEach((node, at) => {
    if (Option.isNone(found) && isTarget(node)) {
      found = Option.some({ node, at });
    }
  });

  return Option.getOrThrowWith(found, () => new Error("the Page has no such block"));
};

const changedLines = (before: string, after: string) => {
  const old = before.split("\n");
  const next = after.split("\n");

  return old.flatMap((line, index) => (line === next[index] ? [] : [index]));
};

describe.each(Object.entries(pages))("the %s Page in Milkdown", (_, page) => {
  it.effect("Milkdown's own serializer would rewrite lines the person never touched", () =>
    Effect.gen(function* () {
      const { view, serialize } = yield* opened(page);

      assert.isAbove(changedLines(page, serialize(view.state.doc)).length, 0);
    }).pipe(Effect.scoped),
  );

  it.effect("left alone, it gives back the Page exactly", () =>
    Effect.gen(function* () {
      const { markdown, view } = yield* opened(page);
      const source = markdown.load(page, view.state.doc);

      assert.strictEqual(markdown.markdownOf(source, view.state.doc), page);
    }).pipe(Effect.scoped),
  );

  it.effect("typing in one paragraph changes only that paragraph's line", () =>
    Effect.gen(function* () {
      const { markdown, view } = yield* opened(page);
      const source = markdown.load(page, view.state.doc);
      const { node, at } = topLevel(view.state.doc, (block) => block.type.name === "paragraph");
      view.dispatch(view.state.tr.insertText(" Checked.", at + node.nodeSize - 1));

      const edited = markdown.markdownOf(source, view.state.doc);
      const [line] = changedLines(page, edited);

      assert.deepStrictEqual(changedLines(page, edited), [line]);
      assert.strictEqual(edited.split("\n")[line ?? 0], `${page.split("\n")[line ?? 0]} Checked.`);
    }).pipe(Effect.scoped),
  );

  it.effect("deleting the first table removes its lines and nothing else", () =>
    Effect.gen(function* () {
      const { markdown, view } = yield* opened(page);
      const source = markdown.load(page, view.state.doc);
      const { node, at } = topLevel(view.state.doc, (block) => block.type.name === "table");
      view.dispatch(view.state.tr.delete(at, at + node.nodeSize));

      const lines = page.split("\n");
      const first = lines.findIndex((line) => line.startsWith("|"));
      const rows = lines.slice(first).findIndex((line) => !line.startsWith("|"));
      // The table's rows go, with the blank line that separated them from the next block.
      const expected = lines.toSpliced(first, rows + 1).join("\n");

      assert.strictEqual(markdown.markdownOf(source, view.state.doc), expected);
    }).pipe(Effect.scoped),
  );
});
