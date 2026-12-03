import { ApiError } from "#domain/apiProblem";
import { Page, PageId } from "@caw/plugin-web/page";
import { Effect } from "effect";
import { Query } from "effect/ui";
import { CawApi } from "../services/CawApi.ts";

export class GetPage extends Query.Service<GetPage>()("pages/GetPage", {
  args: { pageId: PageId },
  success: Page,
  error: ApiError,
  staleTime: "Infinity",
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* CawApi;

      return ({ pageId }) => api.page(pageId);
    }),
  );
}
