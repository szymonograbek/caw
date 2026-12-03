import { PluginContext } from "@gloaming/caw-plugin-sdk/plugin";
import {
  Context,
  Effect,
  FileSystem,
  Layer,
  Option,
  Path,
  PubSub,
  Ref,
  Schema,
  Semaphore,
  Stream,
} from "effect";
import type { NewPage, PageEdit } from "./page.ts";
import { DiscardOutcome, newPageContent, PageId, WorkspaceEvent } from "./page.ts";
import { rebase } from "./page-rebase.ts";
import type { PageFile } from "./page-tree.ts";
import { freshId, inTreeOrder, pageFilesIn, pathFor, titleOf } from "./page-tree.ts";

export class PageNotFound extends Schema.TaggedError<
  PageNotFound,
  { readonly brand: unique symbol }
>()("PageNotFound", { pageId: Schema.String }) {}

/** A Page as its file says: no one's work on it. */
export interface StoredPage {
  readonly id: PageId;
  readonly title: string;
  readonly parentId: Option.Option<PageId>;
  readonly content: string;
}

/** What `save` wrote, and the content it replaced. */
export interface SavedPage {
  readonly page: StoredPage;
  readonly replaced: string;
}

const decodeId = Schema.decodeUnknownOption(PageId);

/** One line per Page with what the list shows, to tell when the list changed. */
const listingOf = (pages: ReadonlyArray<StoredPage>) =>
  pages
    .map((page) => [page.id, page.title, Option.getOrElse(page.parentId, () => "")].join("\t"))
    .join("\n");

/**
 * The person's Pages: Markdown files under `<dataDir>/pages`. Agents edit the
 * same files with their own tools, so every read goes to disk and `changes`
 * reports edits from anyone.
 */
export class PageStore extends Context.Service<
  PageStore,
  {
    /** Every Page, parents before their subpages, siblings by title. */
    readonly list: Effect.Effect<ReadonlyArray<StoredPage>>;
    readonly read: (id: PageId) => Effect.Effect<StoredPage, PageNotFound>;
    /** Adds a Page whose file starts with its title as a heading; its id is the title's slug. */
    readonly create: (page: NewPage) => Effect.Effect<StoredPage, PageNotFound>;
    /**
     * Applies the person's edit on top of the newest file (see `rebase`) and
     * writes the result in one rename.
     */
    readonly save: (id: PageId, edit: PageEdit) => Effect.Effect<SavedPage, PageNotFound>;
    /**
     * Removes the Page's file when its content is still `expected` and it has
     * no subpages; otherwise leaves it. A Page that is already gone is `Gone`
     * too, so calling it twice is fine.
     */
    readonly discard: (id: PageId, expected: string) => Effect.Effect<DiscardOutcome>;
    /** The Page's file, as an absolute path. */
    readonly pathOf: (id: PageId) => Effect.Effect<string, PageNotFound>;
    /** Every Page's file, as an absolute path, without reading the files. */
    readonly paths: Effect.Effect<ReadonlyArray<{ readonly id: PageId; readonly path: string }>>;
    /** `ChangedPage` for each changed file, `ChangedPages` when the list changed. */
    readonly changes: Stream.Stream<WorkspaceEvent>;
  }
>()("@caw/plugin-web/PageStore") {
  static readonly layer = Layer.effect(
    PageStore,
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const plugin = yield* PluginContext;
      const directory = path.join(plugin.dataDir, "pages");
      const writing = yield* Semaphore.make(1);
      const feed = yield* PubSub.unbounded<WorkspaceEvent>();

      // File errors other than a missing Page are defects: a Pages directory
      // Caw cannot read or write leaves the workspace nothing to do.
      yield* Effect.orDie(fs.makeDirectory(directory, { recursive: true }));

      const absolute = (file: PageFile) => path.join(directory, file.path);

      const files = Effect.orDie(fs.readDirectory(directory, { recursive: true })).pipe(
        Effect.map((paths) => pageFilesIn(paths.map((found) => found.split(path.sep).join("/")))),
      );

      const fileOf = Effect.fn("PageStore.fileOf")(function* (id: PageId) {
        const found = (yield* files).find((file) => file.id === id);

        if (found === undefined) {
          return yield* new PageNotFound({ pageId: id });
        }

        return found;
      });

      /** A file that vanished since the directory was listed is a Page that no longer exists. */
      const load = (file: PageFile) =>
        fs.readFileString(absolute(file)).pipe(
          Effect.catchReason(
            "PlatformError",
            "NotFound",
            () => Effect.fail(new PageNotFound({ pageId: file.id })),
            (_, error) => Effect.die(error),
          ),
          Effect.map((content): StoredPage => ({
            id: file.id,
            title: titleOf(file.id, content),
            parentId: file.parentId,
            content,
          })),
        );

      const list = Effect.gen(function* () {
        const all = yield* files;
        const pages = yield* Effect.forEach(all, (file) => load(file).pipe(Effect.option));

        return inTreeOrder(pages.flatMap(Option.toArray));
      }).pipe(Effect.withSpan("PageStore.list"));

      const read = Effect.fn("PageStore.read")(function* (id: PageId) {
        const file = yield* fileOf(id);

        return yield* load(file);
      });

      /** Writes a temporary file beside the target, then renames it into place. */
      const writeAtomically = (target: string, content: string) =>
        Effect.gen(function* () {
          const staged = path.join(path.dirname(target), `.${path.basename(target)}.tmp`);

          yield* fs.makeDirectory(path.dirname(target), { recursive: true });
          yield* fs.writeFileString(staged, content);
          yield* fs.rename(staged, target);
        }).pipe(Effect.orDie);

      const create = Effect.fn("PageStore.create")(function* (page: NewPage) {
        const all = yield* files;

        const parent = yield* Option.match(page.parentId, {
          onNone: () => Effect.succeedNone,
          onSome: (parentId) => Effect.asSome(fileOf(parentId)),
        });

        const id = freshId(page.title, new Set(all.map((file) => file.id)));
        const content = newPageContent(page.title);

        yield* writeAtomically(path.join(directory, pathFor(id, parent)), content);

        return {
          id,
          title: titleOf(id, content),
          parentId: Option.map(parent, (file) => file.id),
          content,
        };
      }, writing.withPermits(1));

      const save = Effect.fn("PageStore.save")(function* (id: PageId, edit: PageEdit) {
        const file = yield* fileOf(id);
        const current = yield* load(file);
        const content = rebase({ base: edit.base, text: edit.text, current: current.content });

        yield* writeAtomically(absolute(file), content);

        return {
          page: { ...current, title: titleOf(id, content), content },
          replaced: current.content,
        };
      }, writing.withPermits(1));

      const gone = DiscardOutcome.cases.Gone.make({});

      const kept = DiscardOutcome.cases.Kept.make({});

      const discard = Effect.fn("PageStore.discard")(function* (id: PageId, expected: string) {
        const all = yield* files;
        const file = all.find((found) => found.id === id);

        if (file === undefined) {
          return gone;
        }

        const current = yield* Effect.option(load(file));

        if (Option.isNone(current)) {
          return gone;
        }

        const hasSubpages = all.some((found) => Option.contains(found.parentId, id));

        if (hasSubpages || current.value.content !== expected) {
          return kept;
        }

        // `force`: a file someone removed since it was read is gone all the same.
        yield* Effect.orDie(fs.remove(absolute(file), { force: true }));

        // A subpage's folder holds its siblings. Removing a folder without
        // `recursive` removes it only when it is empty, so the last one out takes it.
        const folder = path.dirname(absolute(file));

        if (folder !== directory) {
          yield* Effect.ignore(fs.remove(folder));
        }

        return gone;
      }, writing.withPermits(1));

      const pathOf = Effect.fn("PageStore.pathOf")(function* (id: PageId) {
        const file = yield* fileOf(id);

        return absolute(file);
      });

      const initial = yield* list;
      const listing = yield* Ref.make(listingOf(initial));

      /** What one file event means for the workspace. */
      const eventsFor = Effect.fn("PageStore.eventsFor")(function* (changed: string) {
        const name = path.basename(changed);

        const pageId = name.endsWith(".md")
          ? decodeId(name.slice(0, -".md".length))
          : Option.none();

        const pages = yield* list;
        const now = listingOf(pages);
        const before = yield* Ref.getAndSet(listing, now);

        return [
          ...Option.toArray(
            Option.map(pageId, (id) => WorkspaceEvent.cases.ChangedPage.make({ pageId: id })),
          ),
          ...(before === now ? [] : [WorkspaceEvent.cases.ChangedPages.make({})]),
        ];
      });

      yield* fs.watch(directory, { recursive: true }).pipe(
        Stream.mapEffect((event) => eventsFor(event.path)),
        Stream.runForEach((events) => PubSub.publishAll(feed, events)),
        Effect.catchTag("PlatformError", (error) =>
          Effect.logWarning("Stopped watching the Pages directory").pipe(
            Effect.annotateLogs({ directory, error: error.message }),
          ),
        ),
        Effect.forkScoped,
      );

      return {
        list,
        read,
        create,
        save,
        discard,
        pathOf,
        paths: Effect.map(files, (all) =>
          all.map((file) => ({ id: file.id, path: absolute(file) })),
        ),
        changes: Stream.fromPubSub(feed),
      };
    }),
  );
}
