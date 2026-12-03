import { PageEdit, PageId } from "@caw/plugin-web/page";
import { Effect, Option, Ref, Schema, Stream } from "effect";
import { Mount } from "effect/ui";
import type { ApiError } from "#domain/apiProblem";
import { CawApi } from "../../../services/CawApi.ts";
import { whilePageHides } from "./pageHide.ts";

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

        // The fiber runs at once, up to the request it sends, inside the listener.
        yield* whilePageHides(node, () => runInListener(saveLatest(api.savePageOnUnload)));

        yield* Effect.addFinalizer(() => saveLatest(api.savePage));

        yield* Stream.runForEach(changes, ({ maybeEdit }) => Ref.set(latest, maybeEdit));
      }),
    ),
);
