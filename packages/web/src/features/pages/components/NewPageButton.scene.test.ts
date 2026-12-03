import { describe, it } from "@effect/vitest";
import { Effect, Option } from "effect";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { CreatePage, NewPageButtonMessage, NewPageButtonNoDeps } from "./NewPageButton.ts";

const subpageButton = () =>
  HtmlScene.make(NewPageButtonNoDeps, {
    locale: "en",
    maybeParentId: Option.none(),
    label: "Add subpage",
    variant: "Ghost",
    align: "Start",
  });

describe("the New page button", () => {
  it.effect("while the Page is being created, it says so and cannot be pressed", () =>
    Effect.gen(function* () {
      const s = yield* subpageButton();

      s.click(HtmlLocator.role("button", { name: "Add subpage" }))
        .expectExact(CreatePage.make({ title: "Untitled", parentId: Option.none() }))
        .keepPending(CreatePage)
        .expect(HtmlLocator.role("button", { name: "Creating…" }))
        .toHaveAttributes({ "aria-disabled": "true", "aria-busy": "true" })
        .resolve(CreatePage, NewPageButtonMessage.FailedCreatePage({ problem: "Unavailable" }));
    }),
  );

  it.effect("a Page that was not created says why beside the button, with a retry", () =>
    Effect.gen(function* () {
      const s = yield* subpageButton();

      s.click(HtmlLocator.role("button", { name: "Add subpage" }))
        .resolve(CreatePage, NewPageButtonMessage.FailedCreatePage({ problem: "Rejected" }))
        .expect(HtmlLocator.role("alert"))
        .toHaveText("The page was not created. Caw refused the request.Try again")
        .click(HtmlLocator.role("button", { name: "Try again" }))
        .expectExact(CreatePage)
        .expect(HtmlLocator.role("alert"))
        .toBeAbsent()
        .resolve(CreatePage, NewPageButtonMessage.FailedCreatePage({ problem: "Rejected" }));
    }),
  );
});
