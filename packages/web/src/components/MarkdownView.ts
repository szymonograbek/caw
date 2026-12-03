import * as stylex from "@stylexjs/stylex";
import { Option } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { className } from "./className.ts";
import type { Block, Inline, ListItem } from "./markdown.ts";
import { Block as BlockCase, Inline as InlineCase } from "./markdown.ts";
import { color, font, radius, size, space } from "./tokens.stylex.ts";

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

/** The compact scale: body text at the size of the text around it, and tighter spacing. */
const compact = stylex.create({
  body: {
    fontSize: font.sizeSm,
    lineHeight: font.lineBody,
  },
  gap: {
    marginBottom: { default: space.sm, ":last-child": space.none },
  },
  heading: {
    fontSize: font.sizeSm,
    marginBottom: space.xs,
    marginTop: { default: space.md, ":first-child": space.none },
  },
  headingLarge: {
    fontSize: font.sizeMd,
  },
  list: {
    paddingInlineStart: space.lg,
  },
});

/**
 * `Regular` reads as a message on its own, such as an Agent's reply in chat. `Compact` sits
 * beside other text at its size, such as a comment in a thread.
 */
type MarkdownScale = "Regular" | "Compact";

const headingStyle = {
  Regular: {
    1: [styles.headingLarge],
    2: [styles.headingLarge],
    3: [styles.headingMedium],
    4: [styles.headingSmall],
    5: [styles.headingSmall],
    6: [styles.headingSmall],
  },
  Compact: {
    1: [compact.heading, compact.headingLarge],
    2: [compact.heading, compact.headingLarge],
    3: [compact.heading],
    4: [compact.heading],
    5: [compact.heading],
    6: [compact.heading],
  },
} as const;

const isCompact = (scale: MarkdownScale) => scale === "Compact";

const InlineView = <M>(h: Html.H<M>, inline: Inline): View.Content<M> | string =>
  InlineCase.$match(inline, {
    Text: ({ text }) => text,
    Strong: ({ children }) => h.strong.children(InlinesView(h, children)),
    Emphasis: ({ children }) => h.em.children(InlinesView(h, children)),
    Deleted: ({ children }) => h.del.children(InlinesView(h, children)),
    Code: ({ text }) => h.code.class(className(styles.inlineCode)).children(text),
    Link: ({ href, children }) =>
      h.a
        .attrs({ href, target: "_blank", rel: "noopener noreferrer" })
        .class(className(styles.link))
        .children(InlinesView(h, children)),
    LineBreak: () => h.br,
  });

const InlinesView = <M>(
  h: Html.H<M>,
  inlines: ReadonlyArray<Inline>,
): ReadonlyArray<View.Content<M> | string> => inlines.map((inline) => InlineView(h, inline));

const ListItemView = <M>(h: Html.H<M>, item: ListItem, scale: MarkdownScale) =>
  h.li.class(className(styles.listItem)).children(
    Option.match(item.maybeChecked, {
      onNone: () => null,
      onSome: (checked) => (checked ? "☑ " : "☐ "),
    }),
    BlocksView(h, item.blocks, scale),
  );

const CodeBlockView = <M>(h: Html.H<M>, language: Option.Option<string>, code: string) =>
  h.figure.class(className(styles.codePanel)).children(
    Option.match(language, {
      onNone: () => null,
      onSome: (name) => h.figcaption.class(className(styles.codeLanguage)).children(name),
    }),
    h.pre.class(className(styles.pre)).children(h.code.children(code)),
  );

const TableView = <M>(
  h: Html.H<M>,
  header: ReadonlyArray<ReadonlyArray<Inline>>,
  rows: ReadonlyArray<ReadonlyArray<ReadonlyArray<Inline>>>,
) =>
  h.div
    .class(className(styles.tableScroll))
    .children(
      h.table
        .class(className(styles.table))
        .children(
          h.thead.children(
            h.tr.children(
              header.map((cell) =>
                h.th
                  .attr("scope", "col")
                  .class(className(styles.cell))
                  .children(InlinesView(h, cell)),
              ),
            ),
          ),
          h.tbody.children(
            rows.map((row) =>
              h.tr.children(
                row.map((cell) =>
                  h.td.class(className(styles.cell)).children(InlinesView(h, cell)),
                ),
              ),
            ),
          ),
        ),
    );

const headingElement = <M>(h: Html.H<M>, level: 1 | 2 | 3 | 4 | 5 | 6) =>
  ({ 1: h.h1, 2: h.h2, 3: h.h3, 4: h.h4, 5: h.h5, 6: h.h6 })[level];

const BlockView = <M>(h: Html.H<M>, block: Block, scale: MarkdownScale): View.Content<M> =>
  BlockCase.$match(block, {
    Paragraph: ({ inlines }) =>
      h.p
        .class(className(styles.paragraph, isCompact(scale) && compact.gap))
        .children(InlinesView(h, inlines)),
    Plain: ({ inlines }) => h.p.class(className(styles.plain)).children(InlinesView(h, inlines)),
    Heading: ({ level, inlines }) =>
      headingElement(h, level)
        .class(className(styles.heading, ...headingStyle[scale][level]))
        .children(InlinesView(h, inlines)),
    CodeBlock: ({ language, code }) => CodeBlockView(h, language, code),
    Quote: ({ blocks }) =>
      h.blockquote
        .class(className(styles.quote, isCompact(scale) && compact.gap))
        .children(BlocksView(h, blocks, scale)),
    List: ({ ordered, start, items }) => {
      const list = ordered ? h.ol.attr("start", String(start)) : h.ul;

      return list
        .class(className(styles.list, isCompact(scale) && [compact.list, compact.gap]))
        .children(items.map((item) => ListItemView(h, item, scale)));
    },
    Rule: () => h.hr.class(className(styles.rule)),
    Table: ({ header, rows }) => TableView(h, header, rows),
  });

const BlocksView = <M>(
  h: Html.H<M>,
  blocks: ReadonlyArray<Block>,
  scale: MarkdownScale,
): ReadonlyArray<View.Content<M>> => blocks.map((block) => BlockView(h, block, scale));

const MarkdownBody = <M>(
  h: Html.H<M>,
  blocks: ReadonlyArray<Block>,
  scale: MarkdownScale,
): View.Content<M> =>
  h.div
    .class(className(styles.body, isCompact(scale) && compact.body))
    .children(BlocksView(h, blocks, scale));

export const MarkdownView = <M>(h: Html.H<M>, blocks: ReadonlyArray<Block>): View.Content<M> =>
  MarkdownBody(h, blocks, "Regular");

/** Markdown at the size of the text around it, such as an Agent's comment beside a person's. */
export const CompactMarkdownView = <M>(
  h: Html.H<M>,
  blocks: ReadonlyArray<Block>,
): View.Content<M> => MarkdownBody(h, blocks, "Compact");
