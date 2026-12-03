import { PageEdit, PageId } from "@caw/plugin-web/page";
import { Effect, Option, Ref, Schema, Stream } from "effect";
import { Mount } from "effect/ui";
import { CawApi } from "../../../services/CawApi.ts";

/**
 * Saves the edit not saved yet, if any, once the person leaves the Page: when the element
 * unmounts, as on another route. A closing tab loses it, as it always has.
 */
export const SaveOnLeave = Mount.makeStream(
  "SaveOnLeave",
  { args: { pageId: PageId, maybeEdit: Schema.Option(PageEdit) } },
  (_node, opened, changes) =>
    Stream.callback<never, never, CawApi>(() =>
      Effect.gen(function* () {
        const api = yield* CawApi;
        const latest = yield* Ref.make(opened.maybeEdit);

        yield* Effect.addFinalizer(() =>
          Effect.flatMap(Ref.get(latest), (maybeEdit) =>
            Option.match(maybeEdit, {
              onNone: () => Effect.void,
              onSome: (edit) => Effect.ignore(api.savePage(opened.pageId, edit)),
            }),
          ),
        );

        yield* Stream.runForEach(changes, ({ maybeEdit }) => Ref.set(latest, maybeEdit));
      }),
    ),
);
