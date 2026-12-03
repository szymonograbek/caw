import { NewPage, Page, PageId } from "@caw/plugin-web/page";
import { assert, describe, it } from "@effect/vitest";
import { Effect, Layer, Match, Option, Ref, Schema } from "effect";
import type { HttpBody } from "effect/http";
import { HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http";
import { CawApi } from "../../../services/CawApi.ts";
import { answeringCawApi } from "../../../testing/answeringCawApi.ts";
import { draftKey, page } from "../../../testing/fixtures.ts";
import { CreatePage, createPage, FindDraftPage, findDraftPage } from "./pageEditorCommands.ts";
import { PageEditorMessage } from "./pageEditorMessage.ts";

const homelab = PageId.make("homelab");
const encodePage = Schema.encodeSync(Schema.fromJsonString(Page));
const encodeNewPage = Schema.encodeSync(Schema.fromJsonString(NewPage));

const bodyText = (body: HttpBody.HttpBody) =>
  Match.value(body).pipe(
    Match.tag("Uint8Array", ({ body: bytes }) => new TextDecoder().decode(bytes)),
    Match.orElse(() => ""),
  );

/**
 * Caw answering every request with a Page holding `stored`. `requests` collects what the
 * client asked for, as `METHOD path body`.
 */
const caw = (stored: string) =>
  Effect.gen(function* () {
    const requests = yield* Ref.make<ReadonlyArray<string>>([]);

    const client = HttpClient.make((request) =>
      Effect.gen(function* () {
        const path = new URL(request.url).pathname;

        yield* Ref.update(requests, (sent) => [
          ...sent,
          `${request.method} ${path} ${bodyText(request.body)}`,
        ]);

        return HttpClientResponse.fromWeb(
          request,
          new Response(encodePage(page(stored, { id: homelab })), { status: 201 }),
        );
      }),
    ).pipe(HttpClient.mapRequest(HttpClientRequest.prependUrl("http://caw.test")));

    const api = CawApi.layer.pipe(Layer.provide(Layer.succeed(HttpClient.HttpClient, client)));
    const layer = Layer.mergeAll(CreatePage.layer, FindDraftPage.layer).pipe(Layer.provide(api));

    return { requests, layer };
  });

const create = (content: string) =>
  createPage({ title: "Homelab", parentId: Option.none(), draft: draftKey, content });

describe("CreatePage", () => {
  it.effect("creates a draft with its content and key in one request", () =>
    Effect.gen(function* () {
      const written = "# Homelab\n\nFind a GPU";
      const { requests, layer } = yield* caw(written);
      const result = yield* create(written).effect.pipe(Effect.provide(layer));

      assert.deepStrictEqual(
        result,
        PageEditorMessage.SucceededCreatePage({ page: page(written, { id: homelab }) }),
      );
      assert.deepStrictEqual(yield* Ref.get(requests), [
        `POST /api/pages ${encodeNewPage({
          title: "Homelab",
          parentId: Option.none(),
          content: Option.some({ base: written, text: written }),
          draft: Option.some(draftKey),
        })}`,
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

/** `FindDraftPage` against Caw answering `status` with no body. */
const findAnswered = (status: number) =>
  findDraftPage(draftKey).effect.pipe(
    Effect.provide(FindDraftPage.layer.pipe(Layer.provide(answeringCawApi(status, "")))),
  );

describe("FindDraftPage", () => {
  it.effect("answers the Page a draft became", () =>
    Effect.gen(function* () {
      const { requests, layer } = yield* caw("# Homelab\n\n");
      const result = yield* findDraftPage(draftKey).effect.pipe(Effect.provide(layer));

      assert.deepStrictEqual(
        result,
        PageEditorMessage.SucceededFindDraftPage({
          maybePage: Option.some(page("# Homelab\n\n", { id: homelab })),
        }),
      );
      assert.deepStrictEqual(yield* Ref.get(requests), [`GET /api/drafts/${draftKey} `]);
    }),
  );

  it.effect("answers none for a draft that became no Page, and reports other refusals", () =>
    Effect.gen(function* () {
      assert.deepStrictEqual(
        yield* findAnswered(404),
        PageEditorMessage.SucceededFindDraftPage({ maybePage: Option.none() }),
      );
      assert.deepStrictEqual(
        yield* findAnswered(503),
        PageEditorMessage.FailedFindDraftPage({ problem: "Unavailable" }),
      );
    }),
  );
});
