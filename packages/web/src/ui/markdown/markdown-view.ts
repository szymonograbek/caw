import * as stylex from "@stylexjs/stylex";
import { Option } from "effect";
import type { Html, HtmlBuilder } from "foldkit/html";
import { className } from "../class-name.ts";
import { color, font, radius, size, space } from "../tokens.stylex.ts";
import type { Block, Inline, ListItem } from "./markdown.ts";
import { Block as BlockCase, Inline as InlineCase } from "./markdown.ts";

const styles = stylex.create({
  body: {
    color: color.text,
    fontSize: font.sizeMd,
    lineHeight: font.lineBody,
    overflowWrap: "anywhere",
  },
  paragraph: {
    marginBlock: space.none,
    marginBottom: space.md,
  },
  plain: {
    marginBlock: space.none,
  },
  heading: {
    fontWeight: font.weightSemibold,
    lineHeight: font.lineTight,
    marginBottom: space.sm,
    marginTop: space.lg,
  },
  headingLarge: {
    fontSize: font.sizeXl,
  },
  headingMedium: {
    fontSize: font.sizeLg,
  },
  headingSmall: {
    fontSize: font.sizeMd,
  },
  inlineCode: {
    borderRadius: radius.sm,
    paddingBlock: space.xxs,
    paddingInline: space.xs,
    backgroundColor: color.raised,
    fontFamily: font.mono,
    fontSize: font.sizeInlineCode,
  },
  codePanel: {
    borderColor: color.border,
    borderRadius: radius.md,
    borderStyle: "solid",
    borderWidth: size.hairline,
    marginBlock: space.none,
    marginInline: space.none,
    overflow: "hidden",
    backgroundColor: color.code,
    marginBottom: space.md,
  },
  codeLanguage: {
    paddingBlock: space.xs,
    paddingInline: space.md,
    color: color.muted,
    fontFamily: font.mono,
    fontSize: font.sizeXs,
    borderBottomColor: color.border,
    borderBottomStyle: "solid",
    borderBottomWidth: size.hairline,
  },
  pre: {
    margin: space.none,
    padding: space.md,
    fontFamily: font.mono,
    fontSize: font.sizeSm,
    lineHeight: font.lineBody,
    overflowX: "auto",
  },
  quote: {
    marginBlock: space.none,
    marginInline: space.none,
    borderInlineStartColor: color.borderStrong,
    borderInlineStartStyle: "solid",
    borderInlineStartWidth: space.xxs,
    color: color.muted,
    paddingInlineStart: space.lg,
    marginBottom: space.md,
  },
  list: {
    marginBlock: space.none,
    paddingInlineStart: space.xl,
    marginBottom: space.md,
  },
  listItem: {
    marginBottom: space.xs,
  },
  link: {
    color: color.text,
    textDecorationColor: { default: color.muted, ":hover": color.text },
    textUnderlineOffset: space.xxs,
  },
  rule: {
    borderColor: color.border,
    borderStyle: "solid",
    borderWidth: size.hairline,
    marginBlock: space.lg,
  },
  tableScroll: {
    marginBottom: space.md,
    overflowX: "auto",
  },
  table: {
    borderCollapse: "collapse",
    fontSize: font.sizeSm,
  },
  cell: {
    borderColor: color.border,
    borderStyle: "solid",
    borderWidth: size.hairline,
    paddingBlock: space.xs,
    paddingInline: space.sm,
    textAlign: "start",
  },
});

const headingStyle = {
  1: styles.headingLarge,
  2: styles.headingLarge,
  3: styles.headingMedium,
  4: styles.headingSmall,
  5: styles.headingSmall,
  6: styles.headingSmall,
} as const;

const inlineView = <Message>(inline: Inline, h: HtmlBuilder<Message>): Html | string =>
  InlineCase.$match(inline, {
    Text: ({ text }) => text,
    Strong: ({ children }) => h.strong([], inlinesView(children, h)),
    Emphasis: ({ children }) => h.em([], inlinesView(children, h)),
    Deleted: ({ children }) => h.del([], inlinesView(children, h)),
    Code: ({ text }) => h.code([h.Class(className(styles.inlineCode))], [text]),
    Link: ({ href, children }) =>
      h.a(
        [
          h.Href(href),
          h.Target("_blank"),
          h.Rel("noopener noreferrer"),
          h.Class(className(styles.link)),
        ],
        inlinesView(children, h),
      ),
    LineBreak: () => h.br([]),
  });

const inlinesView = <Message>(inlines: ReadonlyArray<Inline>, h: HtmlBuilder<Message>) =>
  inlines.map((inline) => inlineView(inline, h));

const listItemView = <Message>(item: ListItem, h: HtmlBuilder<Message>) =>
  h.li(
    [h.Class(className(styles.listItem))],
    [
      ...Option.match(item.maybeChecked, {
        onNone: () => [],
        onSome: (checked) => [checked ? "☑ " : "☐ "],
      }),
      ...blocksView(item.blocks, h),
    ],
  );

const codeBlockView = <Message>(
  language: Option.Option<string>,
  code: string,
  h: HtmlBuilder<Message>,
) =>
  h.figure(
    [h.Class(className(styles.codePanel))],
    [
      ...Option.match(language, {
        onNone: () => [],
        onSome: (name) => [h.figcaption([h.Class(className(styles.codeLanguage))], [name])],
      }),
      h.pre([h.Class(className(styles.pre))], [h.code([], [code])]),
    ],
  );

const tableView = <Message>(
  header: ReadonlyArray<ReadonlyArray<Inline>>,
  rows: ReadonlyArray<ReadonlyArray<ReadonlyArray<Inline>>>,
  h: HtmlBuilder<Message>,
) =>
  h.div(
    [h.Class(className(styles.tableScroll))],
    [
      h.table(
        [h.Class(className(styles.table))],
        [
          h.thead(
            [],
            [
              h.tr(
                [],
                header.map((cell) =>
                  h.th([h.Scope("col"), h.Class(className(styles.cell))], inlinesView(cell, h)),
                ),
              ),
            ],
          ),
          h.tbody(
            [],
            rows.map((row) =>
              h.tr(
                [],
                row.map((cell) => h.td([h.Class(className(styles.cell))], inlinesView(cell, h))),
              ),
            ),
          ),
        ],
      ),
    ],
  );

const blockView = <Message>(block: Block, h: HtmlBuilder<Message>): Html =>
  BlockCase.$match(block, {
    Paragraph: ({ inlines }) =>
      h.p([h.Class(className(styles.paragraph))], inlinesView(inlines, h)),
    Plain: ({ inlines }) => h.p([h.Class(className(styles.plain))], inlinesView(inlines, h)),
    Heading: ({ level, inlines }) =>
      h[`h${level}`](
        [h.Class(className(styles.heading, headingStyle[level]))],
        inlinesView(inlines, h),
      ),
    CodeBlock: ({ language, code }) => codeBlockView(language, code, h),
    Quote: ({ blocks }) => h.blockquote([h.Class(className(styles.quote))], blocksView(blocks, h)),
    List: ({ ordered, start, items }) =>
      ordered
        ? h.ol(
            [h.Start(start), h.Class(className(styles.list))],
            items.map((item) => listItemView(item, h)),
          )
        : h.ul(
            [h.Class(className(styles.list))],
            items.map((item) => listItemView(item, h)),
          ),
    Rule: () => h.hr([h.Class(className(styles.rule))]),
    Table: ({ header, rows }) => tableView(header, rows, h),
  });

const blocksView = <Message>(blocks: ReadonlyArray<Block>, h: HtmlBuilder<Message>) =>
  blocks.map((block) => blockView(block, h));

/** Renders parsed Markdown as elements and text nodes; it never injects HTML. */
export const markdownView = <Message>(blocks: ReadonlyArray<Block>, h: HtmlBuilder<Message>) =>
  h.div([h.Class(className(styles.body))], blocksView(blocks, h));
