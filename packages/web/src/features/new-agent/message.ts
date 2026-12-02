import { Dialog } from "@foldkit/ui";
import { Schema } from "effect";
import { defineMessageUnion } from "foldkit/message";
import { ApiProblem } from "../../runtime/api-problem.ts";
import { AgentSummary } from "@caw/plugin-web/web-agent";

export const Message = defineMessageUnion({
  GotDialogMessage: { message: Dialog.Message },
  UpdatedName: { value: Schema.String },
  UpdatedPurpose: { value: Schema.String },
  UpdatedDescription: { value: Schema.String },
  SubmittedForm: {},
  ClickedCancel: {},
  ClickedDismissProblem: {},
  SucceededCreateAgent: { agent: AgentSummary },
  FailedCreateAgent: { problem: ApiProblem },
});

export type Message = typeof Message.Type;

/** Tells the parent which Agent Caw created, so it can list it and open its chat. */
export const OutMessage = defineMessageUnion({
  CreatedAgent: { agent: AgentSummary },
});

export type OutMessage = typeof OutMessage.Type;
