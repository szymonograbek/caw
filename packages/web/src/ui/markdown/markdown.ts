import { Array, Data, Match, Option } from "effect";
import type { MarkedToken, Token, Tokens } from "marked";
import { Lexer } from "marked";

interface Text {
  readonly _tag: "Text";
  readonly text: string;
}

interface Strong {
  readonly _tag: "Strong";
  readonly children: ReadonlyArray<Inline>;
}

interface Emphasis {
  readonly _tag: "Emphasis";
  readonly children: ReadonlyArray<Inline>;
}

interface Deleted {
  readonly _tag: "Deleted";
  readonly children: ReadonlyArray<Inline>;
}

interface Code {
  readonly _tag: "Code";
  readonly text: string;
}

interface Link {
  readonly _tag: "Link";
  readonly href: string;
  readonly children: ReadonlyArray<Inline>;
}

interface LineBreak {
  readonly _tag: "LineBreak";
}

/** Text inside a block. Every string is plain text: nothing is ever rendered as HTML. */
export type Inline = Text | Strong | Emphasis | Deleted | Code | Link | LineBreak;

export const Inline = Data.taggedEnum<Inline>();

interface Paragraph {
  readonly _tag: "Paragraph";
  readonly inlines: ReadonlyArray<Inline>;
}

/** A tight list item's text, which has no paragraph spacing. */
interface Plain {
  readonly _tag: "Plain";
  readonly inlines: ReadonlyArray<Inline>;
}

interface Heading {
  readonly _tag: "Heading";
  readonly level: 1 | 2 | 3 | 4 | 5 | 6;
  readonly inlines: ReadonlyArray<Inline>;
}

interface CodeBlock {
  readonly _tag: "CodeBlock";
  readonly language: Option.Option<string>;
  readonly code: string;
}

interface Quote {
  readonly _tag: "Quote";
  readonly blocks: ReadonlyArray<Block>;
}

export interface ListItem {
  /** `Some` for a task item: whether it is checked. */
  readonly maybeChecked: Option.Option<boolean>;
  readonly blocks: ReadonlyArray<Block>;
}

interface List {
  readonly _tag: "List";
  readonly ordered: boolean;
  readonly start: number;
  readonly items: ReadonlyArray<ListItem>;
}

interface Rule {
  readonly _tag: "Rule";
}

interface Table {
  readonly _tag: "Table";
  readonly header: ReadonlyArray<ReadonlyArray<Inline>>;
  readonly rows: ReadonlyArray<ReadonlyArray<ReadonlyArray<Inline>>>;
}

export type Block = Paragraph | Plain | Heading | CodeBlock | Quote | List | Rule | Table;

export const Block = Data.taggedEnum<Block>();

const markedTypes: ReadonlySet<string> = new Set<MarkedToken["type"]>([
  "blockquote",
  "br",
  "checkbox",
  "code",
  "codespan",
  "def",
  "del",
  "em",
  "escape",
  "heading",
  "hr",
  "html",
  "image",
  "link",
  "list",
  "list_item",
  "paragraph",
  "space",
  "strong",
  "table",
  "text",
]);

/**
 * marked types every token as `MarkedToken | Generic`, where `Generic` exists
 * for extension tokens. This lexer runs no extensions, so each token whose
 * `type` is one of marked's own has that type's shape.
 */
const isMarkedToken = (token: Token): token is MarkedToken => markedTypes.has(token.type);

const entities = new Map([
  ["amp", "&"],
  ["lt", "<"],
  ["gt", ">"],
  ["quot", '"'],
  ["apos", "'"],
  ["nbsp", " "],
]);

/** marked keeps entities such as `&amp;` in text; a text node would show them literally. */
const decodeEntities = (text: string) =>
  text.replaceAll(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (entity, body: string) => {
    if (body.startsWith("#x") || body.startsWith("#X")) {
      return String.fromCodePoint(Number.parseInt(body.slice(2), 16));
    }

    if (body.startsWith("#")) {
      return String.fromCodePoint(Number.parseInt(body.slice(1), 10));
    }

    return entities.get(body.toLowerCase()) ?? entity;
  });

/** Links open only on web and mail addresses; anything else, such as `javascript:`, stays text. */
const safeHref = (href: string) =>
  Option.liftPredicate(href, (candidate) => /^(https?:|mailto:)/i.test(candidate.trim()));

const headingLevel = (depth: number): Heading["level"] =>
  Match.value(depth).pipe(
    Match.when(1, () => 1 as const),
    Match.when(2, () => 2 as const),
    Match.when(3, () => 3 as const),
    Match.when(4, () => 4 as const),
    Match.when(5, () => 5 as const),
    Match.orElse(() => 6 as const),
  );

const inlinesOf = (tokens: ReadonlyArray<Token>): ReadonlyArray<Inline> =>
  Array.flatMap(tokens, (token) =>
    isMarkedToken(token) ? inlineOf(token) : [Inline.Text({ text: token.raw })],
  );

const inlineOf = (token: MarkedToken): ReadonlyArray<Inline> =>
  Match.value(token).pipe(
    Match.discriminatorsExhaustive("type")({
      strong: ({ tokens }) => [Inline.Strong({ children: inlinesOf(tokens) })],
      em: ({ tokens }) => [Inline.Emphasis({ children: inlinesOf(tokens) })],
      del: ({ tokens }) => [Inline.Deleted({ children: inlinesOf(tokens) })],
      codespan: ({ text }) => [Inline.Code({ text: decodeEntities(text) })],
      br: () => [Inline.LineBreak()],
      link: ({ href, tokens }) =>
        Option.match(safeHref(href), {
          onNone: () => inlinesOf(tokens),
          onSome: (safe) => [Inline.Link({ href: safe, children: inlinesOf(tokens) })],
        }),
      image: ({ href, text }) =>
        Option.match(safeHref(href), {
          onNone: () => [Inline.Text({ text: decodeEntities(text) })],
          onSome: (safe) => [
            Inline.Link({ href: safe, children: [Inline.Text({ text: decodeEntities(text) })] }),
          ],
        }),
      text: (text) => textInlines(text),
      escape: ({ text }) => [Inline.Text({ text: decodeEntities(text) })],
      html: ({ text }) => [Inline.Text({ text })],
      checkbox: ({ checked }) => [Inline.Text({ text: checked ? "☑ " : "☐ " })],
      blockquote: ({ raw }) => [Inline.Text({ text: raw })],
      code: ({ text }) => [Inline.Code({ text })],
      def: () => [],
      heading: ({ tokens }) => inlinesOf(tokens),
      hr: () => [],
      list: ({ raw }) => [Inline.Text({ text: raw })],
      list_item: ({ tokens }) => inlinesOf(tokens),
      paragraph: ({ tokens }) => inlinesOf(tokens),
      space: () => [],
      table: ({ raw }) => [Inline.Text({ text: raw })],
    }),
  );

const textInlines = (token: Tokens.Text): ReadonlyArray<Inline> =>
  token.tokens === undefined
    ? [Inline.Text({ text: decodeEntities(token.text) })]
    : inlinesOf(token.tokens);

const listItemOf = (item: Tokens.ListItem): ListItem => ({
  maybeChecked: item.task ? Option.some(item.checked === true) : Option.none(),
  blocks: blocksOf(item.tokens.filter((token) => token.type !== "checkbox")),
});

const tableCells = (cells: ReadonlyArray<Tokens.TableCell>) =>
  cells.map((cell) => inlinesOf(cell.tokens));

const blockOf = (blockToken: MarkedToken): ReadonlyArray<Block> =>
  Match.value(blockToken).pipe(
    Match.discriminatorsExhaustive("type")({
      paragraph: ({ tokens }) => [Block.Paragraph({ inlines: inlinesOf(tokens) })],
      text: (text) => [Block.Plain({ inlines: textInlines(text) })],
      heading: ({ depth, tokens }) => [
        Block.Heading({ level: headingLevel(depth), inlines: inlinesOf(tokens) }),
      ],
      code: ({ lang, text }) => [
        Block.CodeBlock({
          language: Option.filter(Option.fromNullishOr(lang), (name) => name.length > 0),
          code: text,
        }),
      ],
      blockquote: ({ tokens }) => [Block.Quote({ blocks: blocksOf(tokens) })],
      list: ({ ordered, start, items }) => [
        Block.List({
          ordered,
          start: start === "" ? 1 : start,
          items: items.map(listItemOf),
        }),
      ],
      hr: () => [Block.Rule()],
      table: ({ header, rows }) => [
        Block.Table({ header: tableCells(header), rows: rows.map(tableCells) }),
      ],
      html: ({ text }) => [Block.Paragraph({ inlines: [Inline.Text({ text })] })],
      space: () => [],
      def: () => [],
      list_item: (item) => listItemOf(item).blocks,
      br: () => [],
      checkbox: () => [],
      codespan: (token) => [Block.Plain({ inlines: inlineOf(token) })],
      del: (token) => [Block.Plain({ inlines: inlineOf(token) })],
      em: (token) => [Block.Plain({ inlines: inlineOf(token) })],
      escape: (token) => [Block.Plain({ inlines: inlineOf(token) })],
      image: (token) => [Block.Plain({ inlines: inlineOf(token) })],
      link: (token) => [Block.Plain({ inlines: inlineOf(token) })],
      strong: (token) => [Block.Plain({ inlines: inlineOf(token) })],
    }),
  );

const blocksOf = (tokens: ReadonlyArray<Token>): ReadonlyArray<Block> =>
  Array.flatMap(tokens, (token) =>
    isMarkedToken(token)
      ? blockOf(token)
      : [Block.Paragraph({ inlines: [Inline.Text({ text: token.raw })] })],
  );

/** Parses Markdown (GitHub flavour) into blocks whose text is always plain. */
export const parseMarkdown = (source: string): ReadonlyArray<Block> =>
  blocksOf(new Lexer({ gfm: true }).lex(source));
