import { Dialog } from "@foldkit/ui";
import type { I18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { Option } from "effect";
import { Submodel } from "foldkit";
import type { HtmlBuilder } from "foldkit/html";
import { i18nFor } from "../../i18n/i18n.ts";
import type { Locale } from "../../i18n/locales.ts";
import { problemCopy } from "../../runtime/api-problem.ts";
import { button, submitButton } from "../../ui/button.ts";
import { dialogPanel } from "../../ui/dialog-panel.ts";
import { form } from "../../ui/form.ts";
import { notice } from "../../ui/notice.ts";
import { textAreaField, textField } from "../../ui/text-field.ts";
import { Message } from "./message.ts";
import type { Model } from "./model.ts";
import { Submission } from "./model.ts";
import { toNewAgent } from "./update.ts";

const copy = {
  title: msg`New agent`,
  description: msg`An agent has its own memory and keeps one continuous chat with you.`,
  name: msg`Name`,
  namePlaceholder: msg`e.g. Atlas`,
  purpose: msg`Purpose`,
  purposePlaceholder: msg`e.g. Plans my week and keeps my notes in order`,
  purposeHint: msg`Optional. It becomes the agent's CLAUDE.md, which it reads in every session.`,
  agentDescription: msg`Description`,
  agentDescriptionPlaceholder: msg`e.g. Plans my week`,
  agentDescriptionHint: msg`Optional. One line, up to 200 characters, shown in the sidebar and used to hand it work from your Pages.`,
  create: msg`Create agent`,
  creating: msg`Creating…`,
  cancel: msg`Cancel`,
  dismiss: msg`Dismiss`,
};

/** View inputs reach the runtime as data, so the view looks up its `I18n` from the locale itself. */
export type ViewInputs = Readonly<{ locale: Locale }>;

const problemView = (model: Model, i18n: I18n, h: HtmlBuilder<Message>) =>
  Submission.match(model.submission, {
    Editing: () => [],
    Submitting: () => [],
    Failed: ({ problem }) => [
      notice(
        {
          text: i18n._(problemCopy[problem]),
          tone: "Problem",
          dismissLabel: i18n._(copy.dismiss),
          onDismiss: Message.ClickedDismissProblem(),
        },
        h,
      ),
    ],
  });

export const view = Submodel.defineView<Model, Message, ViewInputs>((model, { locale }, h) => {
  const i18n = i18nFor(locale);
  const isSubmitting = Submission.guards.Submitting(model.submission);

  return h.submodel({
    slotId: model.dialog.id,
    model: model.dialog,
    view: Dialog.view,
    viewInputs: {
      hasDescription: true,
      toView: (render) =>
        dialogPanel(
          render,
          {
            title: i18n._(copy.title),
            description: i18n._(copy.description),
            content: [
              form(
                {
                  onSubmit: Message.SubmittedForm(),
                  fields: [
                    textField(
                      {
                        id: "new-agent-name",
                        label: i18n._(copy.name),
                        value: model.name,
                        placeholder: i18n._(copy.namePlaceholder),
                        maybeDescription: Option.none(),
                        onInput: (value) => Message.UpdatedName({ value }),
                      },
                      h,
                    ),
                    textField(
                      {
                        id: "new-agent-description",
                        label: i18n._(copy.agentDescription),
                        value: model.description,
                        placeholder: i18n._(copy.agentDescriptionPlaceholder),
                        maybeDescription: Option.some(i18n._(copy.agentDescriptionHint)),
                        onInput: (value) => Message.UpdatedDescription({ value }),
                      },
                      h,
                    ),
                    textAreaField(
                      {
                        id: "new-agent-purpose",
                        label: i18n._(copy.purpose),
                        value: model.purpose,
                        placeholder: i18n._(copy.purposePlaceholder),
                        maybeDescription: Option.some(i18n._(copy.purposeHint)),
                        onInput: (value) => Message.UpdatedPurpose({ value }),
                        rows: 3,
                      },
                      h,
                    ),
                    ...problemView(model, i18n, h),
                  ],
                  actions: [
                    button(
                      {
                        label: i18n._(copy.cancel),
                        variant: "Ghost",
                        onClick: Message.ClickedCancel(),
                        isDisabled: false,
                        maybeIcon: Option.none(),
                        isWide: false,
                      },
                      h,
                    ),
                    submitButton(
                      {
                        label: i18n._(isSubmitting ? copy.creating : copy.create),
                        isDisabled: isSubmitting || Option.isNone(toNewAgent(model)),
                      },
                      h,
                    ),
                  ],
                },
                h,
              ),
            ],
          },
          h,
        ),
    },
    toParentMessage: (message) => Message.GotDialogMessage({ message }),
  });
});
