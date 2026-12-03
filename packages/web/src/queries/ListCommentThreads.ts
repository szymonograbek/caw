import { ApiError } from "#domain/apiProblem";
import { PageId } from "@caw/plugin-web/page";
import { CommentThread } from "@caw/plugin-web/page-comment";
import { Effect, Schema } from "effect";
import { Query } from "effect/ui";
import { CawApi } from "../services/CawApi.ts";

export class ListCommentThreads extends Query.Service<ListCommentThreads>()(
  "pages/ListCommentThreads",
  {
    args: { pageId: PageId },
    success: Schema.Array(CommentThread),
    error: ApiError,
    staleTime: "Infinity",
  },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* CawApi;

      return ({ pageId }) => api.threads(pageId);
    }),
  );
}
