import { PluginContext } from "@gloaming/caw-plugin-sdk/plugin";
import { Context, Effect, Layer, Option, Schema, Semaphore } from "effect";
import type { DraftKey, NewPage, PageEdit } from "./page.ts";
import { PageId } from "./page.ts";
import { PageReview } from "./page-review.ts";
import type { PageNotFound, StoredPage } from "./page-store.ts";
import { PageStore } from "./page-store.ts";
import { newPageOf } from "./page-tree.ts";

/** No Page exists for the draft: it was never created, or its Page is gone. */
export class DraftNotFound extends Schema.TaggedError<
  DraftNotFound,
  { readonly brand: unique symbol }
>()("DraftNotFound", { draft: Schema.String }) {}

const keyOf = (draft: DraftKey) => `page-draft:${draft}`;

/**
 * Creates Pages for `POST /pages`, one per draft however many requests name it: a tab that
 * closes while a create is on its way sends the draft again, and either may arrive first. Each
 * draft's Page id is kept in the Plugin's key-value store, so a restart keeps it too.
 */
export class PageDrafts extends Context.Service<
  PageDrafts,
  {
    /**
     * Creates the Page, with its first content saved as the person's edit, so Page review
     * reads it. When the draft already became a Page that still exists, saves the content on
     * it instead (see `NewPage`).
     */
    readonly create: (page: NewPage) => Effect.Effect<StoredPage, PageNotFound>;
    /** The Page the draft became. It waits for a create of the draft that is under way. */
    readonly find: (draft: DraftKey) => Effect.Effect<StoredPage, DraftNotFound>;
  }
>()("@caw/plugin-web/PageDrafts") {
  static readonly layer = Layer.effect(
    PageDrafts,
    Effect.gen(function* () {
      const plugin = yield* PluginContext;
      const store = yield* PageStore;
      const review = yield* PageReview;
      // Looking a draft up and creating its Page must not interleave, or two requests for
      // one draft would both find nothing and create two Pages.
      const creating = yield* Semaphore.make(1);

      const pageOf = (draft: DraftKey) =>
        Effect.flatMap(
          plugin.get(keyOf(draft), PageId),
          Option.match({
            onNone: () => Effect.succeedNone,
            onSome: (id) => Effect.option(store.read(id)),
          }),
        );

      const createNew = Effect.fn("PageDrafts.createNew")(function* (page: NewPage) {
        const first = Option.map(page.content, (edit) => newPageOf(page.title, edit.text));

        const created = yield* store.create({
          title: Option.match(first, { onNone: () => page.title, onSome: ({ title }) => title }),
          parentId: page.parentId,
        });

        if (Option.isSome(page.draft)) {
          yield* plugin.set(keyOf(page.draft.value), PageId, created.id);
        }

        if (Option.isNone(first) || first.value.content === created.content) {
          return created;
        }

        return yield* review.save(created.id, {
          base: created.content,
          text: first.value.content,
        });
      });

      /** A request for a draft that is a Page already: what it sends beyond `base` is an edit. */
      const saveAgain = (existing: StoredPage, title: string, content: Option.Option<PageEdit>) =>
        Option.match(content, {
          onNone: () => Effect.succeed(existing),
          onSome: ({ base, text }) =>
            base === text
              ? Effect.succeed(existing)
              : review.save(existing.id, {
                  base: newPageOf(title, base).content,
                  text: newPageOf(title, text).content,
                }),
        });

      const create = Effect.fn("PageDrafts.create")(function* (page: NewPage) {
        const existing = yield* Option.match(page.draft, {
          onNone: () => Effect.succeedNone,
          onSome: pageOf,
        });

        return yield* Option.match(existing, {
          onNone: () => createNew(page),
          onSome: (stored) => saveAgain(stored, page.title, page.content),
        });
      }, creating.withPermits(1));

      const find = Effect.fn("PageDrafts.find")(function* (draft: DraftKey) {
        const existing = yield* pageOf(draft);

        return yield* Effect.fromOption(existing).pipe(
          Effect.mapError(() => new DraftNotFound({ draft })),
        );
      }, creating.withPermits(1));

      return { create, find };
    }),
  );
}
