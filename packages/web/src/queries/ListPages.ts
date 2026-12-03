import { ApiError } from "#domain/apiProblem";
import { PageEntry } from "@caw/plugin-web/page";
import { Effect, Schema } from "effect";
import { Query } from "effect/ui";
import { CawApi } from "../services/CawApi.ts";

export class ListPages extends Query.Service<ListPages>()("pages/ListPages", {
  success: Schema.Array(PageEntry),
  error: ApiError,
  staleTime: "Infinity",
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* CawApi;

      return () => api.pages;
    }),
  );
}
