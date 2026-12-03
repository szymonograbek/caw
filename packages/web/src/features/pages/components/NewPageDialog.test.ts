import { Page } from "@caw/plugin-web/page";
import { assert, describe, it } from "@effect/vitest";
import { Effect, Layer, Option, Schema } from "effect";
import { answeringCawApi } from "../../../testing/answeringCawApi.ts";
import { page, pageId } from "../../../testing/fixtures.ts";
import { CreatePage, NewPageDialogMessage } from "./NewPageDialog.ts";

const encodePage = Schema.encodeSync(Schema.fromJsonString(Page));

const created = page("", { parentId: Option.some(pageId) });

const create = CreatePage.make({ page: { title: "GPU", parentId: Option.some(pageId) } });

describe("CreatePage", () => {
  it.effect("reports the Page Caw created", () =>
    Effect.gen(function* () {
      assert.deepStrictEqual(
        yield* create.effect,
        NewPageDialogMessage.SucceededCreatePage({ page: created }),
      );
    }).pipe(
      Effect.provide(
        CreatePage.layer.pipe(Layer.provide(answeringCawApi(201, encodePage(created)))),
      ),
    ),
  );

  it.effect("reports why Caw did not create it", () =>
    Effect.gen(function* () {
      assert.deepStrictEqual(
        yield* create.effect,
        NewPageDialogMessage.FailedCreatePage({ problem: "Unavailable" }),
      );
    }).pipe(Effect.provide(CreatePage.layer.pipe(Layer.provide(answeringCawApi(503, ""))))),
  );
});
