import { ApiError } from "#domain/apiProblem";
import { AgentSummary } from "@caw/plugin-web/web-agent";
import { Effect } from "effect";
import { Query } from "effect/ui";
import { CawApi } from "../services/CawApi.ts";

export class GetMainAgent extends Query.Service<GetMainAgent>()("agents/GetMainAgent", {
  success: AgentSummary,
  error: ApiError,
  staleTime: "Infinity",
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* CawApi;

      return () => api.mainAgent;
    }),
  );
}
