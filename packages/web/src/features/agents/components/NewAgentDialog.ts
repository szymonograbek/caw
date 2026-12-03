import { ListAgents } from "#queries/ListAgents";
import { AgentSummary, NewAgentBody } from "@caw/plugin-web/web-agent";
import type { I18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { Effect, Layer, Option, Schema } from "effect";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { DialogDismissReason } from "effect/ui/kit";
import { Button, SubmitButton } from "#components/Button";
import { DialogPanel } from "#components/DialogPanel";
import { Form } from "#components/Form";
import { TextAreaField, TextField, WrappingTextField } from "#components/FormField";
import { Notice } from "#components/Notice";
import { ApiProblem, problemCopy } from "#domain/apiProblem";
import { Submission } from "#domain/submission";
import { i18nFor } from "../../../i18n/i18n.ts";
import { LocaleSchema } from "../../../i18n/localePrefix.ts";
import { CawApi } from "../../../services/CawApi.ts";
import { DescriptionRoom, descriptionRoom, newAgentOf, oneLine } from "../domain/newAgent.ts";

const copy = {
  title: msg`New agent`,
  description: msg`An agent has its own memory and keeps one continuous chat with you.`,
  name: msg`Name`,
  namePlaceholder: msg`e.g. Atlas`,
  purpose: msg`Purpose`,
  purposePlaceholder: msg`e.g. Check my calendar before planning anything. Keep notes short.`,
  purposeHint: msg`Optional. Instructions the agent always follows, such as how to work and what to know about you.`,
  agentDescription: msg`Description`,
  agentDescriptionPlaceholder: msg`e.g. Plans my week and keeps my notes tidy`,
  agentDescriptionHint: msg`Optional. A short summary shown next to the agent and used to pick the right agent for work on a Page.`,
  descriptionLeft: msg({
    message: "{count, plural, one {# character left.} other {# characters left.}}",
  }),
  descriptionOver: msg({
    message: "{count, plural, one {# character too many.} other {# characters too many.}}",
  }),
  create: msg`Create agent`,
  creating: msg`Creating…`,
  cancel: msg`Cancel`,
  dismiss: msg`Dismiss`,
};

export const NewAgentDialogMessage = UiSchema.TaggedEnum({
  UpdatedName: { value: Schema.String },
  UpdatedPurpose: { value: Schema.String },
  UpdatedDescription: { value: Schema.String },
  SubmittedForm: {},
  ClickedCancel: {},
  RequestedCloseDialog: { reason: DialogDismissReason },
  ClickedDismissProblem: {},
  SucceededCreateAgent: { agent: AgentSummary },
  FailedCreateAgent: { problem: ApiProblem },
});

export const NewAgentDialogEvents = UiSchema.TaggedEnum({
  CreatedAgent: { agent: AgentSummary },
  RequestedClose: {},
});

export class CreateAgent extends Command.Service<CreateAgent>()("agents/CreateAgent", {
  args: { agent: NewAgentBody },
  success: NewAgentDialogMessage,
  invalidates: () => [ListAgents],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* CawApi;

      return ({ agent }) =>
        api.createAgent(agent).pipe(
          Effect.match({
            onSuccess: (created) => NewAgentDialogMessage.SucceededCreateAgent({ agent: created }),
            onFailure: ({ problem }) => NewAgentDialogMessage.FailedCreateAgent({ problem }),
          }),
        );
    }),
  );
}

const NewAgentDialogDef = Html.component({
  name: "NewAgentDialog",
  props: Schema.Struct({ locale: LocaleSchema }),
  model: Schema.Struct({
    name: Schema.String,
    purpose: Schema.String,
    description: Schema.String,
    submission: Submission,
  }),
  message: NewAgentDialogMessage,
  events: NewAgentDialogEvents,
});

const descriptionHint = (i18n: I18n, description: string) => {
  const hint = i18n._(copy.agentDescriptionHint);

  return DescriptionRoom.match(descriptionRoom(description), {
    Plenty: () => hint,
    Near: ({ left }) => `${hint} ${i18n._({ ...copy.descriptionLeft, values: { count: left } })}`,
    Over: ({ by }) => `${hint} ${i18n._({ ...copy.descriptionOver, values: { count: by } })}`,
  });
};

const requestClose = NewAgentDialogDef.update(($) =>
  Submission.guards.Submitting($.model.submission)
    ? $.model
    : $.emit(NewAgentDialogEvents.RequestedClose()),
);

const submit = NewAgentDialogDef.update("SubmittedForm", ($) => {
  if (Submission.guards.Submitting($.model.submission)) {
    return $.model;
  }

  return Option.match(newAgentOf($.model), {
    onNone: () => $.model,
    onSome: (agent) =>
      $.evolve({ submission: Submission.Submitting() }).run(CreateAgent.make({ agent })),
  });
});

export const NewAgentDialogNoDeps = NewAgentDialogDef.make({
  init: () => ({ name: "", purpose: "", description: "", submission: Submission.Editing() }),
  update: {
    UpdatedName: ($, { value }) => $.evolve({ name: value }),
    UpdatedPurpose: ($, { value }) => $.evolve({ purpose: value }),
    UpdatedDescription: ($, { value }) => $.evolve({ description: oneLine(value) }),
    SubmittedForm: submit,
    ClickedCancel: requestClose,
    RequestedCloseDialog: requestClose,
    ClickedDismissProblem: ($) => $.evolve({ submission: Submission.Editing() }),
    SucceededCreateAgent: ($, { agent }) => $.emit(NewAgentDialogEvents.CreatedAgent({ agent })),
    FailedCreateAgent: ($, { problem }) => $.evolve({ submission: Submission.Failed({ problem }) }),
  },
  view: (h, model) => {
    const i18n = i18nFor(h.props.locale);
    const isSubmitting = Submission.guards.Submitting(model.submission);

    const problemNotice = Submission.match(model.submission, {
      Editing: () => null,
      Submitting: () => null,
      Failed: ({ problem }) =>
        Notice(h, {
          text: i18n._(problemCopy[problem]),
          tone: "Problem",
          dismissLabel: i18n._(copy.dismiss),
          onDismiss: NewAgentDialogMessage.ClickedDismissProblem(),
        }),
    });

    return DialogPanel(h, {
      title: i18n._(copy.title),
      description: i18n._(copy.description),
      onRequestClose: (reason) => NewAgentDialogMessage.RequestedCloseDialog({ reason }),
      content: [
        Form(h, {
          onSubmit: NewAgentDialogMessage.SubmittedForm(),
          fields: [
            TextField(h, {
              key: "name",
              label: i18n._(copy.name),
              value: model.name,
              placeholder: i18n._(copy.namePlaceholder),
              maybeDescription: Option.none(),
              onInput: (value) => NewAgentDialogMessage.UpdatedName({ value }),
            }),
            WrappingTextField(h, {
              key: "description",
              label: i18n._(copy.agentDescription),
              value: model.description,
              placeholder: i18n._(copy.agentDescriptionPlaceholder),
              maybeDescription: Option.some(descriptionHint(i18n, model.description)),
              onInput: (value) => NewAgentDialogMessage.UpdatedDescription({ value }),
              onEnter: NewAgentDialogMessage.SubmittedForm(),
            }),
            TextAreaField(h, {
              key: "purpose",
              label: i18n._(copy.purpose),
              value: model.purpose,
              placeholder: i18n._(copy.purposePlaceholder),
              maybeDescription: Option.some(i18n._(copy.purposeHint)),
              onInput: (value) => NewAgentDialogMessage.UpdatedPurpose({ value }),
              rows: 3,
            }),
            problemNotice,
          ],
          actions: [
            Button(h, {
              label: i18n._(copy.cancel),
              variant: "Ghost",
              onPress: NewAgentDialogMessage.ClickedCancel(),
              isDisabled: isSubmitting,
              maybeIcon: Option.none(),
              isWide: false,
            }),
            SubmitButton(h, {
              label: i18n._(isSubmitting ? copy.creating : copy.create),
              isDisabled: isSubmitting || Option.isNone(newAgentOf(model)),
            }),
          ],
        }),
      ],
    });
  },
});

export const NewAgentDialog = NewAgentDialogNoDeps.pipe(
  Component.provide(CreateAgent.layer.pipe(Layer.provide(CawApi.layer))),
);
