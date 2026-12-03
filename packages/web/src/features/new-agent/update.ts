import { AgentDescription } from "@gloaming/caw-plugin-sdk/agent";
import { Dialog } from "@foldkit/ui";
import { Option, Schema, String } from "effect";
import { Update } from "foldkit";
import { modifyFields } from "foldkit/struct";
import type { CawApi } from "../../runtime/caw-api.ts";
import type { NewAgentBody } from "@caw/plugin-web/web-agent";
import { CreateAgent } from "./command.ts";
import { Message, OutMessage } from "./message.ts";
import type { Model } from "./model.ts";
import { Submission } from "./model.ts";

type UpdateReturn = Update.ReturnWithOutMessage<Model, Message, OutMessage, CawApi>;

const dialogId = "new-agent";

export const init = (): Model => ({
  dialog: Dialog.init({ id: dialogId, focusSelector: "#new-agent-name" }),
  name: "",
  purpose: "",
  description: "",
  submission: Submission.Editing(),
});

const empty = (dialog: Model["dialog"]): Model => modifyFields(init(), { dialog: () => dialog });

/** Closing the dialog drops what was typed, so the next open starts blank. */
const foldDialogOutMessage = Dialog.OutMessage.match<Update.Step<Model, Message>>({
  Opened: () => (model) => ({ model }),
  Closed: () => (model) => ({ model: empty(model.dialog) }),
});

const dialogFold = {
  read: (model: Model) => Option.some(model.dialog),
  write: (model: Model, dialog: Model["dialog"]) => modifyFields(model, { dialog: () => dialog }),
  toParentMessage: (message: Dialog.Message) => Message.GotDialogMessage({ message }),
  foldOutMessage: foldDialogOutMessage,
};

const foldDialog = Update.foldChild({ update: Dialog.update, ...dialogFold });

/** Opens the dialog with an empty form. */
export const open: Update.Step<Model, Message> = Update.foldChildStep({
  update: Dialog.open,
  ...dialogFold,
});

const close = Update.foldChildStep({ update: Dialog.close, ...dialogFold });

const decodeDescription = Schema.decodeOption(AgentDescription);

/**
 * The trimmed form as an Agent to create, or none while the name is blank or
 * Caw would refuse the description, such as one over 200 characters.
 */
export const toNewAgent = (model: Model): Option.Option<NewAgentBody> => {
  const name = String.trim(model.name);
  const purpose = String.trim(model.purpose);
  const description = String.trim(model.description);
  const maybeDescription = decodeDescription(description);

  if (String.isEmpty(name) || (String.isNonEmpty(description) && Option.isNone(maybeDescription))) {
    return Option.none();
  }

  return Option.some({
    name,
    purpose: String.isEmpty(purpose) ? Option.none() : Option.some(purpose),
    description: maybeDescription,
  });
};

export const update = (model: Model, message: Message): UpdateReturn =>
  Message.match(message, {
    GotDialogMessage: ({ message: dialogMessage }) => foldDialog(model, dialogMessage),
    UpdatedName: ({ value }) => ({ model: modifyFields(model, { name: () => value }) }),
    UpdatedPurpose: ({ value }) => ({ model: modifyFields(model, { purpose: () => value }) }),
    UpdatedDescription: ({ value }) => ({
      model: modifyFields(model, { description: () => value }),
    }),
    SubmittedForm: () => {
      if (Submission.guards.Submitting(model.submission)) {
        return { model };
      }

      return Option.match(toNewAgent(model), {
        onNone: () => ({ model }),
        onSome: (agent) => ({
          model: modifyFields(model, { submission: () => Submission.Submitting() }),
          commands: [CreateAgent({ agent })],
        }),
      });
    },
    ClickedCancel: () => close(model),
    ClickedDismissProblem: () => ({
      model: modifyFields(model, { submission: () => Submission.Editing() }),
    }),
    SucceededCreateAgent: ({ agent }) =>
      Update.withOutMessage(close(model), OutMessage.CreatedAgent({ agent })),
    FailedCreateAgent: ({ problem }) => ({
      model: modifyFields(model, { submission: () => Submission.Failed({ problem }) }),
    }),
  });
