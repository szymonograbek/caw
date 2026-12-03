import { Option, Schema } from "effect";
import { newPageContent, PageId, reservedPageId } from "./page.ts";
import { slugOf } from "./slug.ts";

/*
 * How Pages lie on disk, under the pages directory: `<id>.md`, and a subpage
 * in the folder named after its parent's id, next to the parent's file
 * (`homelab.md`, `homelab/gpu.md`). Paths here are relative and use `/`.
 */

/** One Page's file. */
export interface PageFile {
  readonly id: PageId;
  /** Relative to the pages directory, such as `homelab/gpu.md`. */
  readonly path: string;
  readonly parentId: Option.Option<PageId>;
}

const decodeId = Schema.decodeUnknownOption(PageId);

const depthOf = (path: string) => path.split("/").length;

const folderOf = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf("/")));

const nameOf = (path: string) => path.slice(path.lastIndexOf("/") + 1);

/**
 * The Pages among the files under the pages directory. A file counts when its
 * name is `<id>.md` with a valid id; when two files share an id, the one
 * nearer the top wins. A folder whose Page file is missing makes its files
 * top-level Pages.
 */
export const pageFilesIn = (paths: ReadonlyArray<string>): ReadonlyArray<PageFile> => {
  const claimed = new Map<PageId, string>();

  const sorted = paths
    .filter((path) => path.endsWith(".md"))
    .toSorted((a, b) => depthOf(a) - depthOf(b) || a.localeCompare(b));

  for (const path of sorted) {
    const id = decodeId(nameOf(path).slice(0, -".md".length));

    if (Option.isSome(id) && !claimed.has(id.value)) {
      claimed.set(id.value, path);
    }
  }

  const claimedPaths = new Set(claimed.values());

  return Array.from(claimed, ([id, path]) => {
    const folder = folderOf(path);

    const parentId =
      folder !== "" && claimedPaths.has(`${folder}.md`) ? decodeId(nameOf(folder)) : Option.none();

    return { id, path, parentId };
  });
};

/** The text of the first `# ` heading, when there is one with something besides spaces. */
const headingOf = (content: string): Option.Option<string> =>
  Option.fromNullishOr(/^# +(.+?)\s*$/m.exec(content)?.[1]).pipe(
    Option.filter((heading) => heading.trim() !== ""),
  );

/** The first `# ` heading, or the id when the Page has none. */
export const titleOf = (id: PageId, content: string): string =>
  Option.getOrElse(headingOf(content), () => id);

/**
 * A new Page's title and first Markdown, from the `text` it is created with: the title is the
 * text's first `# ` heading, or `title` when it has none, written above the text as its heading.
 */
export const newPageOf = (
  title: string,
  text: string,
): { readonly title: string; readonly content: string } =>
  Option.match(headingOf(text), {
    onSome: (heading) => ({ title: heading, content: text }),
    onNone: () => ({ title, content: `${newPageContent(title)}${text}` }),
  });

/** Where a new Page goes: at the top, or in its parent's folder. */
export const pathFor = (id: PageId, parent: Option.Option<PageFile>): string =>
  Option.match(parent, {
    onNone: () => `${id}.md`,
    onSome: (file) => {
      const folder = folderOf(file.path);
      const own = folder === "" ? file.id : `${folder}/${file.id}`;

      return `${own}/${id}.md`;
    },
  });

/**
 * An id for a new Page titled `title`: its slug, with `-2`, `-3`... when taken or reserved,
 * and `page` when the title has no letters or digits.
 */
export const freshId = (title: string, taken: ReadonlySet<string>): PageId => {
  const slug = slugOf(title) === "" ? "page" : slugOf(title);
  let candidate = slug;

  for (let suffix = 2; taken.has(candidate) || candidate === reservedPageId; suffix += 1) {
    candidate = `${slug}-${suffix}`;
  }

  return PageId.make(candidate);
};

/** Parents before their subpages, siblings by title. */
export const inTreeOrder = <
  P extends {
    readonly id: PageId;
    readonly title: string;
    readonly parentId: Option.Option<PageId>;
  },
>(
  pages: ReadonlyArray<P>,
): ReadonlyArray<P> => {
  const byTitle = pages.toSorted(
    (a, b) => a.title.localeCompare(b.title) || a.id.localeCompare(b.id),
  );

  const ordered: Array<P> = [];

  const visit = (parentId: Option.Option<PageId>) => {
    for (const page of byTitle) {
      if (Option.getOrUndefined(page.parentId) === Option.getOrUndefined(parentId)) {
        ordered.push(page);
        visit(Option.some(page.id));
      }
    }
  };

  visit(Option.none());

  return ordered;
};
