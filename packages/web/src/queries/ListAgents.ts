import { ApiError } from "#domain/apiProblem";
import { AgentSummary } from "@caw/plugin-web/web-agent";
import { Effect, Schema } from "effect";
import { Query } from "effect/ui";
import { CawApi } from "../services/CawApi.ts";

export class ListAgents extends Query.Service<ListAgents>()("agents/ListAgents", {
  success: Schema.Array(AgentSummary),
  error: ApiError,
  staleTime: "Infinity",
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* CawApi;

      return () => api.agents;
    }),
  );
}
