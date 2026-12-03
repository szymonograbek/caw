import type { PageEntry, PageId } from "@caw/plugin-web/page";
import { PageWork } from "@caw/plugin-web/page";
import { Array, Option } from "effect";

export interface PageNode {
  readonly entry: PageEntry;
  readonly children: ReadonlyArray<PageNode>;
}

const childrenOf = (entries: ReadonlyArray<PageEntry>, parentId: PageId) =>
  entries.filter((entry) => Option.contains(entry.parentId, parentId));

const nodeOf = (entries: ReadonlyArray<PageEntry>, entry: PageEntry): PageNode => ({
  entry,
  children: childrenOf(entries, entry.id).map((child) => nodeOf(entries, child)),
});

const isKnown = (entries: ReadonlyArray<PageEntry>, pageId: PageId) =>
  entries.some((entry) => entry.id === pageId);

export const pageTree = (entries: ReadonlyArray<PageEntry>): ReadonlyArray<PageNode> =>
  entries.flatMap((entry) => {
    const isTop = Option.match(entry.parentId, {
      onNone: () => true,
      onSome: (parentId) => !isKnown(entries, parentId),
    });

    return isTop ? [nodeOf(entries, entry)] : [];
  });

export const subpagesOf = (
  entries: ReadonlyArray<PageEntry>,
  pageId: PageId,
): ReadonlyArray<PageEntry> => childrenOf(entries, pageId);

const findEntry = (entries: ReadonlyArray<PageEntry>, pageId: PageId) =>
  Array.findFirst(entries, (entry) => entry.id === pageId);

const pathTo = (
  entries: ReadonlyArray<PageEntry>,
  maybeParentId: Option.Option<PageId>,
  seen: ReadonlyArray<PageId>,
): ReadonlyArray<PageEntry> =>
  Option.match(
    Option.flatMap(maybeParentId, (parentId) => findEntry(entries, parentId)),
    {
      onNone: () => [],
      onSome: (parent) =>
        seen.includes(parent.id)
          ? []
          : [...pathTo(entries, parent.parentId, [...seen, parent.id]), parent],
    },
  );

/** The Pages from the top down to `maybeParentId`: where a Page under it sits. */
export const pathAbove = (
  entries: ReadonlyArray<PageEntry>,
  maybeParentId: Option.Option<PageId>,
): ReadonlyArray<PageEntry> => pathTo(entries, maybeParentId, []);

export const ancestorsOf = (
  entries: ReadonlyArray<PageEntry>,
  pageId: PageId,
): ReadonlyArray<PageEntry> =>
  pathTo(
    entries,
    Option.flatMap(findEntry(entries, pageId), (entry) => entry.parentId),
    [pageId],
  );

export const busyPages = (entries: ReadonlyArray<PageEntry>): ReadonlyArray<PageEntry> =>
  entries.filter((entry) => !PageWork.guards.Idle(entry.work));

type Placed = Readonly<{ entry: PageEntry; depth: number }>;

const flattenFrom = (nodes: ReadonlyArray<PageNode>, depth: number): ReadonlyArray<Placed> =>
  nodes.flatMap((node) => [{ entry: node.entry, depth }, ...flattenFrom(node.children, depth + 1)]);

export const flattenTree = (nodes: ReadonlyArray<PageNode>): ReadonlyArray<Placed> =>
  flattenFrom(nodes, 0);
