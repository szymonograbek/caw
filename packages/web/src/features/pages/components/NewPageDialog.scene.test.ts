import { PageId } from "@caw/plugin-web/page";
import { describe, it } from "@effect/vitest";
import { Effect, Option } from "effect";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { entry, page, pageId } from "../../../testing/fixtures.ts";
import {
  CreatePage,
  NewPageDialogEvents,
  NewPageDialogMessage,
  NewPageDialogNoDeps,
} from "./NewPageDialog.ts";

const title = HtmlLocator.role("textbox", { name: "Title" });
const inside = HtmlLocator.role("combobox", { name: "Inside" });
const create = HtmlLocator.role("button", { name: "Create page" });

const nonBreakingIndent = " ".repeat(3);

const entries = [
  entry(pageId, "Homelab PC research", Option.none()),
  entry("gpu", "GPU", Option.some(pageId)),
  entry("trip", "Trip", Option.none()),
];

const newPageDialog = (maybeParentId: Option.Option<typeof pageId>) =>
  HtmlScene.make(NewPageDialogNoDeps, { locale: "en", maybeParentId }).pipe(
    Effect.map((s) => s.loaded("pages", entries)),
  );

describe("New page dialog", () => {
  it.effect("offers every Page as a parent, nested ones indented under theirs", () =>
    Effect.gen(function* () {
      const s = yield* newPageDialog(Option.none());

      s.expect(HtmlLocator.role("dialog", { name: "New page" }))
        .toExist()
        .expect(inside)
        .toHaveValue("")
        .expect(HtmlLocator.role("option"))
        .toHaveCount(4)
        .expect(HtmlLocator.role("option", { name: "Nothing, a top-level page" }))
        .toExist()
        .expect(HtmlLocator.role("option", { name: "Homelab PC research" }))
        .toHaveAttribute("value", pageId)
        .expect(HtmlLocator.role("option", { name: `${nonBreakingIndent}GPU` }))
        .toHaveAttribute("value", "gpu")
        .expect(create)
        .toHaveAttribute("aria-disabled", "true");
    }),
  );

  it.effect("added from a Page, it starts inside that Page", () =>
    Effect.gen(function* () {
      const s = yield* newPageDialog(Option.some(pageId));

      s.expect(inside)
        .toHaveValue(pageId)
        .type(title, "GPU")
        .click(create)
        .expectExact(CreatePage.make({ page: { title: "GPU", parentId: Option.some(pageId) } }))
        .expect(HtmlLocator.role("button", { name: "Creating…" }))
        .toHaveAttribute("aria-disabled", "true")
        .resolve(
          CreatePage,
          NewPageDialogMessage.SucceededCreatePage({
            page: page("", { parentId: Option.some(pageId) }),
          }),
        )
        .emitted(
          NewPageDialogEvents.CreatedPage({ page: page("", { parentId: Option.some(pageId) }) }),
        );
    }),
  );

  it.effect("the chosen parent is the one Caw gets, and a failure says why", () =>
    Effect.gen(function* () {
      const s = yield* newPageDialog(Option.none());

      s.type(title, "Trip notes")
        .change(inside, "trip")
        .expect(inside)
        .toHaveValue("trip")
        .submit(title)
        .expectExact(
          CreatePage.make({
            page: { title: "Trip notes", parentId: Option.some(PageId.make("trip")) },
          }),
        )
        .resolve(CreatePage, NewPageDialogMessage.FailedCreatePage({ problem: "Rejected" }))
        .expect(HtmlLocator.role("alert"))
        .toHaveText("Caw refused the request.")
        .click(HtmlLocator.role("button", { name: "Dismiss" }))
        .expect(HtmlLocator.role("alert"))
        .toBeAbsent();
    }),
  );

  it.effect("Cancel asks the parent to close it", () =>
    Effect.gen(function* () {
      const s = yield* newPageDialog(Option.none());

      s.click(HtmlLocator.role("button", { name: "Cancel" })).emitted(
        NewPageDialogEvents.RequestedClose(),
      );
    }),
  );
});
