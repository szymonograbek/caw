import type { ElementNode } from "@openuidev/lang-core";
import { createParser, isElementNode } from "@openuidev/lang-core";
import { Match, Option, Result, Schema, Struct } from "effect";
import { dashboardLibrary } from "./dashboard-library.ts";
import type { Block } from "./dashboard-node.ts";
import {
  DashboardView,
  List,
  Metric,
  PageLink,
  Progress,
  Row,
  Section,
  Text,
} from "./dashboard-node.ts";

const parser = createParser(dashboardLibrary.toJSONSchema(), "Dashboard");

type Props = ElementNode["props"];

/** A Block, or nothing when it was dropped, with the problems found in it and inside it. */
interface Read {
  readonly block: Option.Option<Block>;
  readonly problems: ReadonlyArray<string>;
}

const where = (node: ElementNode) => {
  const id = node.statementId ?? node.componentId;

  return id === undefined ? node.typeName : `${node.typeName} (${id})`;
};

/** A component's props, decoded with its Block's own fields, become the Block. */
const decodeProps = <A, I>(
  node: ElementNode,
  schema: Schema.Codec<A, I>,
  props: Props,
  make: (decoded: A) => Block,
): Read =>
  Result.match(Schema.decodeUnknownResult(schema)(props), {
    onSuccess: (decoded): Read => ({ block: Option.some(make(decoded)), problems: [] }),
    onFailure: (error): Read => ({
      block: Option.none(),
      problems: [`Dropped ${where(node)}: ${error.message}`],
    }),
  });

const MetricProps = Metric.mapFields(Struct.omit(["_tag"]));
const TextProps = Text.mapFields(Struct.omit(["_tag"]));
const ListProps = List.mapFields(Struct.omit(["_tag"]));
const ProgressProps = Progress.mapFields(Struct.omit(["_tag"]));
const PageLinkProps = PageLink.mapFields(Struct.omit(["_tag"]));
const Titled = Schema.Struct({ title: Schema.String });
const Untitled = Schema.Struct({});

interface Children {
  readonly blocks: ReadonlyArray<Block>;
  readonly problems: ReadonlyArray<string>;
}

/**
 * The Blocks in a container's `children`. The parser already dropped the
 * components it could not read, as `null`, and reported them.
 */
const readChildren = (props: Props): Children => {
  const children = props["children"];
  const nodes = Array.isArray(children) ? children.filter(isElementNode) : [];
  const read = nodes.map(readBlock);

  return {
    blocks: read.flatMap((child) => Option.toArray(child.block)),
    problems: read.flatMap((child) => child.problems),
  };
};

/** A container: its children first, then its own fields. */
const readContainer = <A, I>(
  node: ElementNode,
  schema: Schema.Codec<A, I>,
  make: (decoded: A, children: ReadonlyArray<Block>) => Block,
): Read => {
  const children = readChildren(node.props);
  const own = decodeProps(node, schema, node.props, (decoded) => make(decoded, children.blocks));

  return { block: own.block, problems: [...own.problems, ...children.problems] };
};

const readBlock = (node: ElementNode): Read => {
  const { props } = node;

  return Match.value(node.typeName).pipe(
    Match.when("Section", () =>
      readContainer(node, Titled, ({ title }, children) => Section.make({ title, children })),
    ),
    Match.when("Row", () => readContainer(node, Untitled, (_, children) => Row.make({ children }))),
    Match.when("Metric", () =>
      decodeProps(node, MetricProps, { ...props, hint: props["hint"] ?? null }, (fields) =>
        Metric.make(fields),
      ),
    ),
    Match.when("Text", () => decodeProps(node, TextProps, props, (fields) => Text.make(fields))),
    Match.when("List", () => decodeProps(node, ListProps, props, (fields) => List.make(fields))),
    Match.when("Progress", () =>
      decodeProps(node, ProgressProps, props, (fields) => Progress.make(fields)),
    ),
    Match.when("PageLink", () =>
      decodeProps(node, PageLinkProps, props, (fields) => PageLink.make(fields)),
    ),
    Match.orElse(() => ({
      block: Option.none(),
      problems: [`Dropped ${where(node)}: not a block.`],
    })),
  );
};

/** What the parser itself reports: dropped components, missing and unused statements. */
const parserProblems = (meta: ReturnType<typeof parser.parse>["meta"]) => [
  ...meta.errors.map((error) => error.message),
  ...meta.unresolved.map((name) => `\`${name}\` is used but never defined.`),
  ...meta.orphaned.map((name) => `\`${name}\` is defined but nothing uses it, so it is not shown.`),
];

/**
 * Reads a Dashboard written in OpenUI Lang with Caw's library. Blank text is
 * `Empty`. A block that does not decode is dropped and named in `problems`,
 * so one mistake never hides the rest; without a `root = Dashboard(...)` the
 * Dashboard is `Invalid`.
 */
export const readDashboard = (source: string): DashboardView => {
  if (source.trim() === "") {
    return DashboardView.cases.Empty.make({});
  }

  const result = parser.parse(source);
  const problems = parserProblems(result.meta);
  const root = result.root;

  if (root === null || root.typeName !== "Dashboard") {
    return DashboardView.cases.Invalid.make({
      problems: [...problems, "The program needs a `root = Dashboard(title, [blocks])` statement."],
    });
  }

  const children = readChildren(root.props);

  return Result.match(Schema.decodeUnknownResult(Titled)(root.props), {
    onSuccess: ({ title }) =>
      DashboardView.cases.Ready.make({
        dashboard: { title, children: children.blocks },
        problems: [...problems, ...children.problems],
      }),
    onFailure: (error) =>
      DashboardView.cases.Invalid.make({
        problems: [...problems, `The Dashboard's title: ${error.message}`],
      }),
  });
};
