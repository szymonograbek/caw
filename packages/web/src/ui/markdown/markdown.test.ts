import { it } from "@effect/vitest";
import { Option, Schema } from "effect";
import { describe, expect } from "vitest";
import type { Block, Inline } from "./markdown.ts";
import { Block as Blocks, Inline as Inlines, parseMarkdown } from "./markdown.ts";

const text = (value: string) => Inlines.Text({ text: value });

const inlinesIn = (block: Block): ReadonlyArray<Inline> =>
  Blocks.$match(block, {
    Paragraph: ({ inlines }) => inlines,
    Plain: ({ inlines }) => inlines,
    Heading: ({ inlines }) => inlines,
    CodeBlock: () => [],
    Quote: ({ blocks }) => blocks.flatMap(inlinesIn),
    List: ({ items }) => items.flatMap((item) => item.blocks.flatMap(inlinesIn)),
    Rule: () => [],
    Table: ({ header, rows }) => [...header.flat(), ...rows.flat(2)],
  });

const nested = (inline: Inline): ReadonlyArray<Inline> =>
  Inlines.$match(inline, {
    Text: () => [inline],
    Strong: ({ children }) => [inline, ...children.flatMap(nested)],
    Emphasis: ({ children }) => [inline, ...children.flatMap(nested)],
    Deleted: ({ children }) => [inline, ...children.flatMap(nested)],
    Code: () => [inline],
    Link: ({ children }) => [inline, ...children.flatMap(nested)],
    LineBreak: () => [inline],
  });

const linkHrefs = (source: string) =>
  parseMarkdown(source)
    .flatMap(inlinesIn)
    .flatMap(nested)
    .flatMap((inline) => (Inlines.$is("Link")(inline) ? [inline.href] : []));

describe("parseMarkdown", () => {
  it("maps headings, emphasis, inline code and links to their own nodes", () => {
    expect(
      parseMarkdown("## Plan for *today*\n\nRun `bun test`, see [docs](https://caw.dev)."),
    ).toEqual([
      Blocks.Heading({
        level: 2,
        inlines: [text("Plan for "), Inlines.Emphasis({ children: [text("today")] })],
      }),
      Blocks.Paragraph({
        inlines: [
          text("Run "),
          Inlines.Code({ text: "bun test" }),
          text(", see "),
          Inlines.Link({ href: "https://caw.dev", children: [text("docs")] }),
          text("."),
        ],
      }),
    ]);
  });

  it("keeps a fenced code block's language and text as written", () => {
    expect(parseMarkdown("```ts\nconst a = 1 < 2;\n```")).toEqual([
      Blocks.CodeBlock({ language: Option.some("ts"), code: "const a = 1 < 2;" }),
    ]);
  });

  it("numbers an ordered list from its first number and marks task items", () => {
    expect(parseMarkdown("3. first\n4. [x] second")).toEqual([
      Blocks.List({
        ordered: true,
        start: 3,
        items: [
          { maybeChecked: Option.none(), blocks: [Blocks.Plain({ inlines: [text("first")] })] },
          {
            maybeChecked: Option.some(true),
            blocks: [Blocks.Plain({ inlines: [text("second")] })],
          },
        ],
      }),
    ]);
  });

  it("turns raw HTML into text instead of markup", () => {
    expect(parseMarkdown("<script>alert(1)</script>")).toEqual([
      Blocks.Paragraph({ inlines: [text("<script>alert(1)</script>")] }),
    ]);
  });

  it("decodes entities, so text nodes show the character and not its escape", () => {
    expect(parseMarkdown("Fish &amp; chips &lt;3 &#128038;")).toEqual([
      Blocks.Paragraph({ inlines: [text("Fish & chips <3 🐦")] }),
    ]);
  });

  it("keeps a link that is not a web or mail address as plain text", () => {
    expect(linkHrefs("[click](javascript:alert(1)) and ![x](data:text/html,hi)")).toEqual([]);
  });

  it.prop(
    "every link it produces points to a web or mail address",
    [
      Schema.String,
      Schema.Literals(["javascript:alert(1)", "https://a.b", "mailto:a@b.c", "data:x"]),
    ],
    ([label, href]) => {
      const hrefs = linkHrefs(`[${label}](${href}) <${href}> ${label}`);

      return hrefs.every((found) => /^(https?:|mailto:)/i.test(found));
    },
  );
});
