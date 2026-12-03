import { NewPage } from "@caw/plugin-web/page";
import { Effect, Option, Ref, Schema, Stream } from "effect";
import { Mount } from "effect/ui";
import { CawApi } from "../../../services/CawApi.ts";
import { whilePageHides } from "./pageHide.ts";

/**
 * Creates the draft when the tab closes or reloads with something in it Caw may not have
 * (`createOnUnload`). Leaving it by another route waits on the editor's navigation block
 * instead, so unmounting sends nothing.
 */
export const CreateOnLeave = Mount.makeStream(
  "CreateOnLeave",
  { args: { maybeCreate: Schema.Option(NewPage) } },
  (node: Element, opened, changes) =>
    Stream.callback<never, never, CawApi>(() =>
      Effect.gen(function* () {
        const api = yield* CawApi;
        const latest = yield* Ref.make(opened.maybeCreate);
        const runInListener = Effect.runForkWith(yield* Effect.context());

        const createLatest = Effect.flatMap(Ref.get(latest), (maybeCreate) =>
          Option.match(maybeCreate, {
            onNone: () => Effect.void,
            onSome: (page) => Effect.ignore(api.createPageOnUnload(page)),
          }),
        );

        // The fiber runs at once, up to the request it sends, inside the listener.
        yield* whilePageHides(node, () => runInListener(createLatest));

        yield* Stream.runForEach(changes, ({ maybeCreate }) => Ref.set(latest, maybeCreate));
      }),
    ),
);
