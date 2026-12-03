import { PageWork } from "@caw/plugin-web/page";
import { assert, describe, it } from "@effect/vitest";
import { Effect, Option } from "effect";
import { Component } from "effect/ui";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { ApiError } from "#domain/apiProblem";
import { entry, shopping } from "../../testing/fixtures.ts";
import { childProps } from "../../testing/childProps.ts";
import { PagesPageNoDeps, ReloadPages } from "./PagesPage.ts";

const pagesIndex = () => HtmlScene.make(PagesPageNoDeps, { locale: "en", mainAgentName: "Caw" });

describe("Pages index", () => {
  it.effect("Pages show in their tree, each with who is busy with it", () =>
    Effect.gen(function* () {
      const s = yield* pagesIndex();

      s.loaded("pages", [
        entry("homelab", "Homelab", Option.none(), PageWork.cases.Reading.make({})),
        entry(
          "gpu",
          "GPU",
          Option.some("homelab"),
          PageWork.cases.Working.make({ agentId: shopping.id, agentName: shopping.name }),
        ),
        entry("trip", "Trip", Option.none()),
      ])
        .expect(HtmlLocator.role("link", { name: /Homelab/ }))
        .toHaveAttribute("href", "/pages/homelab")
        .expect(Locator.text("Caw is reading"))
        .toExist()
        .expect(Locator.text("Shopping is working"))
        .toExist()
        .expect(HtmlLocator.role("link", { name: "Trip" }))
        .toHaveAttribute("href", "/pages/trip");
    }),
  );

  it.effect("fifty Pages with long titles all show", () =>
    Effect.gen(function* () {
      const s = yield* pagesIndex();
      const longTitle = "A very long page title that goes on ".repeat(6);

      s.loaded(
        "pages",
        Array.from({ length: 50 }, (_, index) =>
          entry(`page-${index}`, `${longTitle}${index}`, Option.none()),
        ),
      )
        .expect(HtmlLocator.role("link", { name: `${longTitle}0` }))
        .toExist()
        .expect(HtmlLocator.role("link", { name: `${longTitle}49` }))
        .toExist();
    }),
  );

  it.effect("with no Pages yet it invites the first one", () =>
    Effect.gen(function* () {
      const s = yield* pagesIndex();

      s.loaded("pages", [])
        .expect(HtmlLocator.role("heading", { name: "Write down what you need" }))
        .toExist();
      assert.deepInclude(childProps(s.current.root, "first-page"), {
        label: "Create your first page",
        maybeParentId: Option.none(),
      });
    }),
  );

  it.effect("New page makes a top-level Page, even while the list loads", () =>
    Effect.gen(function* () {
      const s = yield* pagesIndex();

      s.keepPending("pages")
        .expect(HtmlLocator.role("status", { name: "Loading pages" }))
        .toExist();
      assert.deepInclude(childProps(s.current.root, "new-page"), {
        label: "New page",
        maybeParentId: Option.none(),
      });
    }),
  );

  it.effect("a list that did not load can be tried again", () =>
    Effect.gen(function* () {
      const s = yield* pagesIndex();

      s.loadFailed("pages", new ApiError({ problem: "Unavailable", cause: undefined }))
        .expect(HtmlLocator.role("heading", { name: "The pages did not load" }))
        .toExist()
        .click(HtmlLocator.role("button", { name: "Try again" }))
        .expectExact(ReloadPages)
        .resolve(ReloadPages, Component.noop);
    }),
  );
});
