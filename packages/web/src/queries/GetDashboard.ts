import { ApiError } from "#domain/apiProblem";
import { DashboardView } from "@caw/plugin-web/dashboard-node";
import { Effect } from "effect";
import { Query } from "effect/ui";
import { CawApi } from "../services/CawApi.ts";

export class GetDashboard extends Query.Service<GetDashboard>()("dashboard/GetDashboard", {
  success: DashboardView,
  error: ApiError,
  staleTime: "Infinity",
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* CawApi;

      return () => api.dashboard;
    }),
  );
}
