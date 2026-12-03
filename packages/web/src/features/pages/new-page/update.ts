import type { NewPage } from "@caw/plugin-web/page";
import { PageId } from "@caw/plugin-web/page";
import { Dialog } from "@foldkit/ui";
import { Option, Schema, String } from "effect";
import { Update } from "foldkit";
import { modifyFields } from "foldkit/struct";
import type { CawApi } from "../../../runtime/caw-api.ts";
import { CreatePage } from "./command.ts";
import { Message, OutMessage } from "./message.ts";
import type { Model } from "./model.ts";
import { Submission } from "./model.ts";

type UpdateReturn = Update.ReturnWithOutMessage<Model, Message, OutMessage, CawApi>;

const dialogId = "new-page";

/** The id of the title field, which the dialog focuses when it opens. */
export const titleFieldId = "new-page-title";

export const init = (): Model => ({
  dialog: Dialog.init({ id: dialogId, focusSelector: `#${titleFieldId}` }),
  title: "",
  maybeParentId: Option.none(),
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

const openDialog = Update.foldChildStep({ update: Dialog.open, ...dialogFold });

/** Opens the dialog with an empty form, under `maybeParentId` when the person adds a subpage. */
export const open =
  (maybeParentId: Option.Option<PageId>): Update.Step<Model, Message> =>
  (model) =>
    openDialog(modifyFields(model, { maybeParentId: () => maybeParentId }));

const close = Update.foldChildStep({ update: Dialog.close, ...dialogFold });

const decodeParent = Schema.decodeUnknownOption(PageId);

/** The trimmed form as a Page to create, or none while the title is blank. */
export const toNewPage = (model: Model): Option.Option<NewPage> => {
  const title = String.trim(model.title);

  if (String.isEmpty(title)) {
    return Option.none();
  }

  return Option.some({ title, parentId: model.maybeParentId });
};

export const update = (model: Model, message: Message): UpdateReturn =>
  Message.match(message, {
    GotDialogMessage: ({ message: dialogMessage }) => foldDialog(model, dialogMessage),
    UpdatedTitle: ({ value }) => ({ model: modifyFields(model, { title: () => value }) }),
    SelectedParent: ({ value }) => ({
      model: modifyFields(model, { maybeParentId: () => decodeParent(value) }),
    }),
    SubmittedForm: () => {
      if (Submission.guards.Submitting(model.submission)) {
        return { model };
      }

      return Option.match(toNewPage(model), {
        onNone: () => ({ model }),
        onSome: (page) => ({
          model: modifyFields(model, { submission: () => Submission.Submitting() }),
          commands: [CreatePage({ page })],
        }),
      });
    },
    ClickedCancel: () => close(model),
    ClickedDismissProblem: () => ({
      model: modifyFields(model, { submission: () => Submission.Editing() }),
    }),
    SucceededCreatePage: ({ page }) =>
      Update.withOutMessage(close(model), OutMessage.CreatedPage({ page })),
    FailedCreatePage: ({ problem }) => ({
      model: modifyFields(model, { submission: () => Submission.Failed({ problem }) }),
    }),
  });
