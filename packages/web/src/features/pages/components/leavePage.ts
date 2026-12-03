import { PageId } from "@caw/plugin-web/page";
import { Effect, MutableRef, Stream } from "effect";
import { Mount } from "effect/ui";
import { CawApi } from "../../../services/CawApi.ts";
import { PageLeave } from "../domain/pageLeave.ts";

/**
 * Does what `leave` says once the person leaves the Page: when the element unmounts, as on
 * another route, and when the tab closes or reloads. A closing tab gets only the discard;
 * an unsaved edit is lost there as before.
 */
export const LeavePage = Mount.makeStream(
  "LeavePage",
  { args: { pageId: PageId, leave: PageLeave } },
  (_node, opened, changes) =>
    Stream.callback<never, never, CawApi>(() =>
      Effect.gen(function* () {
        const api = yield* CawApi;
        const services = yield* Effect.context();
        // A MutableRef, because the `pagehide` handler must read it synchronously.
        const latest = MutableRef.make(opened.leave);

        yield* Effect.addFinalizer(() =>
          PageLeave.match(MutableRef.get(latest), {
            Keep: () => Effect.void,
            SaveDraft: ({ edit }) => Effect.ignore(api.savePage(opened.pageId, edit)),
            Discard: (discard) => Effect.ignore(api.discardPage(opened.pageId, discard)),
          }),
        );

        // The tab is going away, so the request has to leave inside the handler.
        const closing = () =>
          PageLeave.match(MutableRef.get(latest), {
            Keep: () => undefined,
            SaveDraft: () => undefined,
            Discard: (discard) =>
              Effect.runSyncWith(services)(api.discardPageOnExit(opened.pageId, discard)),
          });

        yield* Effect.acquireRelease(
          Effect.sync(() => window.addEventListener("pagehide", closing)),
          () => Effect.sync(() => window.removeEventListener("pagehide", closing)),
        );

        yield* Stream.runForEach(changes, ({ leave }) =>
          Effect.sync(() => MutableRef.set(latest, leave)),
        );
      }),
    ),
);
