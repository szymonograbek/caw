import type { NewPage, PageEntry, PageId } from "@caw/plugin-web/page";
import { Option, String } from "effect";
import { flattenTree, pageTree } from "./pageTree.ts";

export const newPageOf = (form: {
  readonly title: string;
  readonly maybeParentId: Option.Option<PageId>;
}): Option.Option<NewPage> => {
  const title = String.trim(form.title);

  if (String.isEmpty(title)) {
    return Option.none();
  }

  return Option.some({ title, parentId: form.maybeParentId });
};

export interface ParentOption {
  readonly id: PageId;
  readonly label: string;
}

const nonBreakingIndent = "\u00A0".repeat(3);

export const parentOptions = (entries: ReadonlyArray<PageEntry>): ReadonlyArray<ParentOption> =>
  flattenTree(pageTree(entries)).map(({ entry, depth }) => ({
    id: entry.id,
    label: `${nonBreakingIndent.repeat(depth)}${entry.title}`,
  }));
