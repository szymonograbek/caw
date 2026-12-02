import { Page } from "@caw/plugin-web/page";
import { Dialog } from "@foldkit/ui";
import { Schema } from "effect";
import { defineMessageUnion } from "foldkit/message";
import { ApiProblem } from "../../../runtime/api-problem.ts";

export const Message = defineMessageUnion({
  GotDialogMessage: { message: Dialog.Message },
  UpdatedTitle: { value: Schema.String },
  /** The option the person picked as the parent: a Page's id, or empty for none. */
  SelectedParent: { value: Schema.String },
  SubmittedForm: {},
  ClickedCancel: {},
  ClickedDismissProblem: {},
  SucceededCreatePage: { page: Page },
  FailedCreatePage: { problem: ApiProblem },
});

export type Message = typeof Message.Type;

/** Tells the parent which Page Caw created, so it can list it and open it. */
export const OutMessage = defineMessageUnion({
  CreatedPage: { page: Page },
});

export type OutMessage = typeof OutMessage.Type;
