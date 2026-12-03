import { ListPages } from "#queries/ListPages";
import { NewPage, Page, PageId } from "@caw/plugin-web/page";
import { msg } from "@lingui/core/macro";
import { Effect, Layer, Option, Schema } from "effect";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { DialogDismissReason } from "effect/ui/kit";
import { Button, SubmitButton } from "#components/Button";
import { DialogPanel } from "#components/DialogPanel";
import { Form } from "#components/Form";
import { SelectField, TextField } from "#components/FormField";
import { Notice } from "#components/Notice";
import { ApiProblem, problemCopy } from "#domain/apiProblem";
import { Submission } from "#domain/submission";
import { loadedValue, loadStateOf } from "#domain/loadState";
import { i18nFor } from "../../../i18n/i18n.ts";
import { LocaleSchema } from "../../../i18n/localePrefix.ts";
import { CawApi } from "../../../services/CawApi.ts";
import { newPageOf, parentOptions } from "../domain/newPage.ts";

const copy = {
  title: msg`New page`,
  description: msg`Write what you need on it. An agent picks it up when you pause.`,
  pageTitle: msg`Title`,
  titlePlaceholder: msg`e.g. Homelab PC research`,
  parent: msg`Inside`,
  noParent: msg`Nothing, a top-level page`,
  create: msg`Create page`,
  creating: msg`Creating…`,
  cancel: msg`Cancel`,
  dismiss: msg`Dismiss`,
};

export const NewPageDialogMessage = UiSchema.TaggedEnum({
  UpdatedTitle: { value: Schema.String },
  SelectedParent: { value: Schema.String },
  SubmittedForm: {},
  ClickedCancel: {},
  RequestedCloseDialog: { reason: DialogDismissReason },
  ClickedDismissProblem: {},
  SucceededCreatePage: { page: Page },
  FailedCreatePage: { problem: ApiProblem },
});

export const NewPageDialogEvents = UiSchema.TaggedEnum({
  CreatedPage: { page: Page },
  RequestedClose: {},
});

export class CreatePage extends Command.Service<CreatePage>()("pages/CreatePage", {
  args: { page: NewPage },
  success: NewPageDialogMessage,
  invalidates: () => [ListPages],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* CawApi;

      return ({ page }) =>
        api.createPage(page).pipe(
          Effect.match({
            onSuccess: (created) => NewPageDialogMessage.SucceededCreatePage({ page: created }),
            onFailure: ({ problem }) => NewPageDialogMessage.FailedCreatePage({ problem }),
          }),
        );
    }),
  );
}

const noParent = "";

const decodeParent = Schema.decodeUnknownOption(PageId);

const NewPageDialogDef = Html.component({
  name: "NewPageDialog",
  props: Schema.Struct({ locale: LocaleSchema, maybeParentId: Schema.Option(PageId) }),
  model: Schema.Struct({
    title: Schema.String,
    maybeParentId: Schema.Option(PageId),
    submission: Submission,
  }),
  message: NewPageDialogMessage,
  events: NewPageDialogEvents,
  queries: { pages: { query: ListPages, args: () => ({}) } },
});

const requestClose = NewPageDialogDef.update(($) =>
  Submission.guards.Submitting($.model.submission)
    ? $.model
    : $.emit(NewPageDialogEvents.RequestedClose()),
);

const submit = NewPageDialogDef.update("SubmittedForm", ($) => {
  if (Submission.guards.Submitting($.model.submission)) {
    return $.model;
  }

  return Option.match(newPageOf($.model), {
    onNone: () => $.model,
    onSome: (page) =>
      $.evolve({ submission: Submission.Submitting() }).run(CreatePage.make({ page })),
  });
});

export const NewPageDialogNoDeps = NewPageDialogDef.make({
  init: ($) => ({
    title: "",
    maybeParentId: $.props.maybeParentId,
    submission: Submission.Editing(),
  }),
  update: {
    UpdatedTitle: ($, { value }) => $.evolve({ title: value }),
    SelectedParent: ($, { value }) => $.evolve({ maybeParentId: decodeParent(value) }),
    SubmittedForm: submit,
    ClickedCancel: requestClose,
    RequestedCloseDialog: requestClose,
    ClickedDismissProblem: ($) => $.evolve({ submission: Submission.Editing() }),
    SucceededCreatePage: ($, { page }) => $.emit(NewPageDialogEvents.CreatedPage({ page })),
    FailedCreatePage: ($, { problem }) => $.evolve({ submission: Submission.Failed({ problem }) }),
  },
  view: (h, model) => {
    const i18n = i18nFor(h.props.locale);
    const isSubmitting = Submission.guards.Submitting(model.submission);
    const entries = Option.getOrElse(loadedValue(loadStateOf(h.queries.pages)), () => []);

    const problemNotice = Submission.match(model.submission, {
      Editing: () => null,
      Submitting: () => null,
      Failed: ({ problem }) =>
        Notice(h, {
          text: i18n._(problemCopy[problem]),
          tone: "Problem",
          dismissLabel: i18n._(copy.dismiss),
          onDismiss: NewPageDialogMessage.ClickedDismissProblem(),
        }),
    });

    return DialogPanel(h, {
      title: i18n._(copy.title),
      description: i18n._(copy.description),
      onRequestClose: (reason) => NewPageDialogMessage.RequestedCloseDialog({ reason }),
      content: [
        Form(h, {
          onSubmit: NewPageDialogMessage.SubmittedForm(),
          fields: [
            TextField(h, {
              key: "title",
              label: i18n._(copy.pageTitle),
              value: model.title,
              placeholder: i18n._(copy.titlePlaceholder),
              maybeDescription: Option.none(),
              onInput: (value) => NewPageDialogMessage.UpdatedTitle({ value }),
            }),
            SelectField(h, {
              key: "parent",
              label: i18n._(copy.parent),
              value: Option.getOrElse(model.maybeParentId, () => noParent),
              options: [
                { value: noParent, label: i18n._(copy.noParent) },
                ...parentOptions(entries).map((option) => ({
                  value: option.id,
                  label: option.label,
                })),
              ],
              onChange: (value) => NewPageDialogMessage.SelectedParent({ value }),
            }),
            problemNotice,
          ],
          actions: [
            Button(h, {
              label: i18n._(copy.cancel),
              variant: "Ghost",
              onPress: NewPageDialogMessage.ClickedCancel(),
              isDisabled: isSubmitting,
              maybeIcon: Option.none(),
              isWide: false,
            }),
            SubmitButton(h, {
              label: i18n._(isSubmitting ? copy.creating : copy.create),
              isDisabled: isSubmitting || Option.isNone(newPageOf(model)),
            }),
          ],
        }),
      ],
    });
  },
});

export const NewPageDialog = NewPageDialogNoDeps.pipe(
  Component.provide(
    Layer.mergeAll(ListPages.layer, CreatePage.layer).pipe(Layer.provide(CawApi.layer)),
  ),
);
