import { DashboardView } from "@caw/plugin-web/dashboard-node";
import { Schema } from "effect";
import { defineMessageUnion } from "foldkit/message";
import { ApiProblem } from "../../runtime/api-problem.ts";

export const Message = defineMessageUnion({
  SucceededLoadDashboard: { view: DashboardView },
  FailedLoadDashboard: { problem: ApiProblem },
  ClickedRetry: {},
  /** The person picked a suggested request for the Main Agent, as shown to them. */
  ClickedSuggestion: { text: Schema.String },
});

export type Message = typeof Message.Type;

/** Hands a request the person picked to the parent, which owns the Main Agent's chat. */
export const OutMessage = defineMessageUnion({
  ChoseSuggestion: { text: Schema.String },
});

export type OutMessage = typeof OutMessage.Type;
