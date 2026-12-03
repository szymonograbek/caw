import { Page, PageId } from "@caw/plugin-web/page";
import { assert, describe, it } from "@effect/vitest";
import { Effect, Layer, Option, Ref, Schema } from "effect";
import { HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http";
import { CawApi } from "../../../services/CawApi.ts";
import { answeringCawApi } from "../../../testing/answeringCawApi.ts";
import { page } from "../../../testing/fixtures.ts";
import { CreatePage, createPage } from "./pageEditorCommands.ts";
import { PageEditorMessage } from "./pageEditorMessage.ts";

const homelab = PageId.make("homelab");
const encodePage = Schema.encodeSync(Schema.fromJsonString(Page));

/**
 * Caw answering `POST /pages` with a Page holding `createdContent`, and `PUT` with the text
 * it was sent. `requests` collects what the client asked for, as `METHOD path`.
 */
const caw = (createdContent: string) =>
  Effect.gen(function* () {
    const requests = yield* Ref.make<ReadonlyArray<string>>([]);

    const client = HttpClient.make((request) =>
      Effect.gen(function* () {
        const path = new URL(request.url).pathname;
        yield* Ref.update(requests, (sent) => [...sent, `${request.method} ${path}`]);

        const stored = page(request.method === "PUT" ? "# Homelab\n\nFind a GPU" : createdContent, {
          id: homelab,
        });

        return HttpClientResponse.fromWeb(
          request,
          new Response(encodePage(stored), { status: request.method === "POST" ? 201 : 200 }),
        );
      }),
    ).pipe(HttpClient.mapRequest(HttpClientRequest.prependUrl("http://caw.test")));

    const api = CawApi.layer.pipe(Layer.provide(Layer.succeed(HttpClient.HttpClient, client)));
    const layer = CreatePage.layer.pipe(Layer.provide(api));

    return { requests, layer };
  });

const create = (content: string) =>
  createPage({ title: "Homelab", parentId: Option.none(), content });

describe("CreatePage", () => {
  it.effect("a draft that is only its title is created in one request", () =>
    Effect.gen(function* () {
      const { requests, layer } = yield* caw("# Homelab\n\n");
      const result = yield* create("# Homelab\n\n").effect.pipe(Effect.provide(layer));

      assert.deepStrictEqual(
        result,
        PageEditorMessage.SucceededCreatePage({ page: page("# Homelab\n\n", { id: homelab }) }),
      );
      assert.deepStrictEqual(yield* Ref.get(requests), ["POST /api/pages"]);
    }),
  );

  it.effect("a draft with more than its title is created, then given the rest", () =>
    Effect.gen(function* () {
      const { requests, layer } = yield* caw("# Homelab\n\n");
      const result = yield* create("# Homelab\n\nFind a GPU").effect.pipe(Effect.provide(layer));

      assert.deepStrictEqual(
        result,
        PageEditorMessage.SucceededCreatePage({
          page: page("# Homelab\n\nFind a GPU", { id: homelab }),
        }),
      );
      assert.deepStrictEqual(yield* Ref.get(requests), [
        "POST /api/pages",
        "PUT /api/pages/homelab",
      ]);
    }),
  );

  it.effect("a refused draft reports why", () =>
    Effect.gen(function* () {
      const result = yield* create("# Homelab\n\n").effect.pipe(
        Effect.provide(CreatePage.layer.pipe(Layer.provide(answeringCawApi(404, "")))),
      );

      assert.deepStrictEqual(result, PageEditorMessage.FailedCreatePage({ problem: "NotFound" }));
    }),
  );
});
