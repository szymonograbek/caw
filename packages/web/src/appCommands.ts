import { DraftKey, PageId } from "@caw/plugin-web/page";
import { Effect, Option, Random, Schema } from "effect";
import { Command, Router } from "effect/ui";
import { GetMainAgent } from "#queries/GetMainAgent";
import { ListAgents } from "#queries/ListAgents";
import { AppRoute } from "./routes.ts";

export class ReloadAgents extends Command.Service<ReloadAgents>()("agents/ReloadAgents", {
  invalidates: () => [ListAgents, GetMainAgent],
}) {
  static readonly layer = this.toLayer(() => Effect.void);
}

/**
 * Gives the Page a draft became the draft's place in history, so Back and Forward reach the
 * Page and never an empty draft, then carries on with the navigation that waited for it.
 */
export class ShowCreatedPage extends Command.Service<ShowCreatedPage>()("pages/ShowCreatedPage", {
  args: { pageId: PageId, maybeLeaving: Schema.Option(Router.Attempt) },
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      Router.Router,
      (router) =>
        ({ pageId, maybeLeaving }) =>
          Effect.gen(function* () {
            yield* router.replace(AppRoute.Page({ params: { pageId } }));

            if (Option.isSome(maybeLeaving)) {
              yield* router.retry(maybeLeaving.value);
            }
          }),
    ),
  );
}

/** The characters of a draft's key: lowercase letters and digits. */
const draftKeyDigits = 16;

/** Makes up the key of a draft the person just started, from Effect's `Random`. */
export class StartDraft extends Command.Service<StartDraft>()("pages/StartDraft", {
  success: DraftKey,
}) {
  static readonly layer = this.toLayer(() =>
    Effect.map(
      Effect.replicateEffect(Random.nextIntBetween(0, 36, { halfOpen: true }), draftKeyDigits),
      (digits) => DraftKey.make(digits.map((digit) => digit.toString(36)).join("")),
    ),
  );
}
