import { assert, describe, it } from "@effect/vitest";
import { Effect, Option } from "effect";
import { Story } from "effect/ui/testing";
import { entry, page, pageId } from "../../../testing/fixtures.ts";
import {
  CreatePage,
  NewPageDialogEvents,
  NewPageDialogMessage,
  NewPageDialogNoDeps,
} from "./NewPageDialog.ts";

const newPageDialog = (maybeParentId: Option.Option<typeof pageId>) =>
  Story.make(NewPageDialogNoDeps, { locale: "en", maybeParentId }).pipe(
    Effect.map((s) => s.loaded("pages", [entry(pageId, "Homelab PC research", Option.none())])),
  );

describe("New page", () => {
  it.effect("a subpage is created under the Page it was added from, with the trimmed title", () =>
    Effect.gen(function* () {
      const created = page("", { parentId: Option.some(pageId) });
      const s = yield* newPageDialog(Option.some(pageId));

      s.send(NewPageDialogMessage.UpdatedTitle({ value: "  GPU  " }))
        .send(NewPageDialogMessage.SubmittedForm())
        .expectExact(CreatePage.make({ page: { title: "GPU", parentId: Option.some(pageId) } }))
        .resolve(CreatePage, NewPageDialogMessage.SucceededCreatePage({ page: created }))
        .emitted(NewPageDialogEvents.CreatedPage({ page: created }));
    }),
  );

  it.effect("choosing no parent makes a top-level Page, and a blank title creates nothing", () =>
    Effect.gen(function* () {
      const s = yield* newPageDialog(Option.none());

      s.send(NewPageDialogMessage.SelectedParent({ value: pageId }));
      assert.deepStrictEqual(s.model.maybeParentId, Option.some(pageId));

      s.send(NewPageDialogMessage.SelectedParent({ value: "" }));
      assert.deepStrictEqual(s.model.maybeParentId, Option.none());

      s.send(NewPageDialogMessage.UpdatedTitle({ value: "   " }))
        .send(NewPageDialogMessage.SubmittedForm())
        .expectNone();
    }),
  );

  it.effect("a Page Caw refused stays in the form, and a close request then ends it", () =>
    Effect.gen(function* () {
      const s = yield* newPageDialog(Option.none());

      s.send(NewPageDialogMessage.UpdatedTitle({ value: "Trip" }))
        .send(NewPageDialogMessage.SubmittedForm())
        .expectExact(CreatePage.make({ page: { title: "Trip", parentId: Option.none() } }))
        .keepPending(CreatePage)
        .send(NewPageDialogMessage.RequestedCloseDialog({ reason: "escape-key" }))
        .expectExact(CreatePage)
        .resolve(CreatePage, NewPageDialogMessage.FailedCreatePage({ problem: "Rejected" }));
      assert.strictEqual(s.model.title, "Trip");

      s.send(NewPageDialogMessage.ClickedCancel()).emitted(NewPageDialogEvents.RequestedClose());
    }),
  );
});
