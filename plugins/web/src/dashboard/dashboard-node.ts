import { Schema } from "effect";
import { PageId } from "../workspace/page.ts";

/**
 * The Dashboard as a typed tree. The Main Agent writes it in OpenUI Lang; the
 * server parses that with the dashboard library and sends this tree, so the
 * client renders values it can trust. Adding a component means adding it here,
 * to the OpenUI library (`dashboard-library.ts`) and to the client's renderer.
 */
export type Block = Section | Row | Metric | Text | List | Progress | PageLink;

export interface Section {
  readonly _tag: "Section";
  readonly title: string;
  readonly children: ReadonlyArray<Block>;
}

export interface Row {
  readonly _tag: "Row";
  readonly children: ReadonlyArray<Block>;
}

/** How a Block travels as JSON: the same tree, with `null` for a missing Metric hint. */
export type BlockEncoded =
  | SectionEncoded
  | RowEncoded
  | typeof Metric.Encoded
  | typeof Text.Encoded
  | typeof List.Encoded
  | typeof Progress.Encoded
  | typeof PageLink.Encoded;

interface SectionEncoded {
  readonly _tag: "Section";
  readonly title: string;
  readonly children: ReadonlyArray<BlockEncoded>;
}

interface RowEncoded {
  readonly _tag: "Row";
  readonly children: ReadonlyArray<BlockEncoded>;
}

const block = Schema.suspend((): Schema.Codec<Block, BlockEncoded> => Block);

export const Section = Schema.TaggedStruct("Section", {
  title: Schema.String,
  children: Schema.Array(block),
});

/** Blocks side by side, wrapping on a narrow screen. */
export const Row = Schema.TaggedStruct("Row", { children: Schema.Array(block) });

/** One number or short value with its label, such as "Budget · 2000 PLN". */
export const Metric = Schema.TaggedStruct("Metric", {
  label: Schema.String,
  value: Schema.String,
  hint: Schema.OptionFromNullOr(Schema.String),
});

export type Metric = typeof Metric.Type;

/** Markdown prose. */
export const Text = Schema.TaggedStruct("Text", { markdown: Schema.String });

export type Text = typeof Text.Type;

export const List = Schema.TaggedStruct("List", {
  title: Schema.String,
  items: Schema.Array(Schema.String),
});

export type List = typeof List.Type;

/** A labelled bar; `percent` runs 0 to 100. */
export const Progress = Schema.TaggedStruct("Progress", {
  label: Schema.String,
  percent: Schema.Finite.check(Schema.isBetween({ minimum: 0, maximum: 100 })),
});

export type Progress = typeof Progress.Type;

/** A link to one of the person's Pages. */
export const PageLink = Schema.TaggedStruct("PageLink", {
  pageId: PageId,
  label: Schema.String,
});

export type PageLink = typeof PageLink.Type;

export const Block: Schema.Codec<Block, BlockEncoded> = Schema.Union([
  Section,
  Row,
  Metric,
  Text,
  List,
  Progress,
  PageLink,
]);

/** The root: a title over a column of Blocks. */
export const Dashboard = Schema.Struct({ title: Schema.String, children: Schema.Array(Block) });

export type Dashboard = typeof Dashboard.Type;

/**
 * What `GET /dashboard` answers: `Empty` before the Main Agent wrote one,
 * `Ready` with what parsed (`problems` names the parts the parser dropped),
 * or `Invalid` when nothing usable parsed.
 */
export const DashboardView = Schema.TaggedUnion({
  Empty: {},
  Ready: { dashboard: Dashboard, problems: Schema.Array(Schema.String) },
  Invalid: { problems: Schema.Array(Schema.String) },
});

export type DashboardView = typeof DashboardView.Type;
