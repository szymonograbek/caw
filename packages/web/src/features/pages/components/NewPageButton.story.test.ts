import { assert, describe, it } from "@effect/vitest";
import { Effect, Option } from "effect";
import { Router } from "effect/ui";
import { Story } from "effect/ui/testing";
import { AppRoute } from "../../../routes.ts";
import { page, pageId } from "../../../testing/fixtures.ts";
import {
  CreatePage,
  NewPageButtonMessage,
  NewPageButtonNoDeps,
  PageCreation,
} from "./NewPageButton.ts";

const created = page("# Untitled\n\n", { id: pageId, title: "Untitled" });

const button = (maybeParentId: Option.Option<typeof pageId>) =>
  Story.make(NewPageButtonNoDeps, {
    locale: "en",
    maybeParentId,
    label: "New page",
    variant: "Secondary",
    align: "End",
  });

const clicked = NewPageButtonMessage.ClickedCreate({ title: "Untitled" });

describe("creating a Page in one click", () => {
  it.effect("a top-level Page is created with the title it was given, then opens", () =>
    Effect.gen(function* () {
      const s = yield* button(Option.none());

      s.send(clicked)
        .expectExact(CreatePage.make({ title: "Untitled", parentId: Option.none() }))
        .resolve(CreatePage, NewPageButtonMessage.SucceededCreatePage({ page: created }))
        .expectExact(Router.Push);
      assert.deepStrictEqual(s.pending[0]?.command.args, {
        route: AppRoute.Page({ params: { pageId } }),
      });
      s.resolve(Router.Push, "navigated");
      assert.deepStrictEqual(s.model.creation, PageCreation.Creating());
    }),
  );

  it.effect("a subpage is created under the Page it was added from", () =>
    Effect.gen(function* () {
      const s = yield* button(Option.some(pageId));

      s.send(clicked)
        .expectExact(CreatePage.make({ title: "Untitled", parentId: Option.some(pageId) }))
        .resolve(CreatePage, NewPageButtonMessage.SucceededCreatePage({ page: created }))
        .resolve(Router.Push, "navigated");
    }),
  );

  it.effect("clicking again while the Page is being created creates nothing more", () =>
    Effect.gen(function* () {
      const s = yield* button(Option.none());

      s.send(clicked).expectExact(CreatePage).keepPending(CreatePage).send(clicked);
      assert.lengthOf(s.pending, 1);
      s.resolve(CreatePage, NewPageButtonMessage.SucceededCreatePage({ page: created })).resolve(
        Router.Push,
        "navigated",
      );
    }),
  );

  it.effect("a Page that was not created says why, and the next click tries again", () =>
    Effect.gen(function* () {
      const s = yield* button(Option.none());

      s.send(clicked).resolve(
        CreatePage,
        NewPageButtonMessage.FailedCreatePage({ problem: "Unavailable" }),
      );
      assert.deepStrictEqual(s.model.creation, PageCreation.Failed({ problem: "Unavailable" }));

      s.send(clicked)
        .expectExact(CreatePage)
        .resolve(CreatePage, NewPageButtonMessage.SucceededCreatePage({ page: created }))
        .resolve(Router.Push, "navigated");
    }),
  );
});
