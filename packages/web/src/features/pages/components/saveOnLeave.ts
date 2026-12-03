import { PageEdit, PageId } from "@caw/plugin-web/page";
import { Effect, Option, Ref, Schema, Stream } from "effect";
import { Mount } from "effect/ui";
import type { ApiError } from "#domain/apiProblem";
import { CawApi } from "../../../services/CawApi.ts";

/**
 * Saves the edit not saved yet, if any, once the person leaves the Page: when the element
 * unmounts, as on another route, and when the tab closes or reloads before the autosave delay
 * has passed.
 */
export const SaveOnLeave = Mount.makeStream(
  "SaveOnLeave",
  { args: { pageId: PageId, maybeEdit: Schema.Option(PageEdit) } },
  (node: Element, opened, changes) =>
    Stream.callback<never, never, CawApi>(() =>
      Effect.gen(function* () {
        const api = yield* CawApi;
        const latest = yield* Ref.make(opened.maybeEdit);
        const runInListener = Effect.runForkWith(yield* Effect.context());

        const saveLatest = (
          save: (pageId: PageId, edit: PageEdit) => Effect.Effect<unknown, ApiError>,
        ) =>
          Effect.flatMap(Ref.get(latest), (maybeEdit) =>
            Option.match(maybeEdit, {
              onNone: () => Effect.void,
              onSome: (edit) => Effect.ignore(save(opened.pageId, edit)),
            }),
          );

        // A page the browser keeps to show again on Back (`persisted`) still runs its autosave
        // when it comes back, so only a page that is going away saves here.
        const onPageHide = (event: PageTransitionEvent) => {
          if (event.persisted) {
            return;
          }

          // The fiber runs at once, up to the request it sends, inside the listener: the
          // browser runs nothing the listener leaves for later.
          runInListener(saveLatest(api.savePageOnUnload));
        };

        yield* Option.match(Option.fromNullishOr(node.ownerDocument.defaultView), {
          onNone: () => Effect.void,
          onSome: (view) =>
            Effect.acquireRelease(
              Effect.sync(() => view.addEventListener("pagehide", onPageHide)),
              () => Effect.sync(() => view.removeEventListener("pagehide", onPageHide)),
            ),
        });

        yield* Effect.addFinalizer(() => saveLatest(api.savePage));

        yield* Stream.runForEach(changes, ({ maybeEdit }) => Ref.set(latest, maybeEdit));
      }),
    ),
);
