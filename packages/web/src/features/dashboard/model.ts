import { DashboardView } from "@caw/plugin-web/dashboard-node";
import { Option, Schema } from "effect";
import { defineTaggedUnion } from "foldkit/schema";
import { ApiProblem } from "../../runtime/api-problem.ts";
import { Refresh } from "../../shared/refresh.ts";

/** What the Dashboard shows: nothing yet, why it did not load, or what Caw answered. */
export const Board = defineTaggedUnion({
  Loading: {},
  Failed: { problem: ApiProblem },
  Loaded: { view: DashboardView },
});

export type Board = typeof Board.Type;

/** The Dashboard on Home, and whether a reload of it is in flight. */
export const Model = Schema.Struct({ board: Board, refresh: Refresh });

export type Model = typeof Model.Type;

/** The title the Main Agent gave the Dashboard, once one has loaded. */
export const dashboardTitle = (model: Model): Option.Option<string> =>
  Board.match(model.board, {
    Loading: () => Option.none(),
    Failed: () => Option.none(),
    Loaded: ({ view }) =>
      DashboardView.match(view, {
        Empty: () => Option.none(),
        Ready: ({ dashboard }) => Option.some(dashboard.title),
        Invalid: () => Option.none(),
      }),
  });
