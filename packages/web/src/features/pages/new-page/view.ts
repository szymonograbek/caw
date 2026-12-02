import type { PageId } from "@caw/plugin-web/page";
import { Dialog } from "@foldkit/ui";
import type { I18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { Option } from "effect";
import { Submodel } from "foldkit";
import type { HtmlBuilder } from "foldkit/html";
import { i18nFor } from "../../../i18n/i18n.ts";
import type { Locale } from "../../../i18n/locales.ts";
import { problemCopy } from "../../../runtime/api-problem.ts";
import { button, submitButton } from "../../../ui/button.ts";
import { dialogPanel } from "../../../ui/dialog-panel.ts";
import { form } from "../../../ui/form.ts";
import { notice } from "../../../ui/notice.ts";
import { selectField } from "../../../ui/select-field.ts";
import { textField } from "../../../ui/text-field.ts";
import { Message } from "./message.ts";
import type { Model } from "./model.ts";
import { Submission } from "./model.ts";
import { titleFieldId, toNewPage } from "./update.ts";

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

/** A Page the new one can go under, with how deep it sits in the tree. */
export type ParentOption = Readonly<{ id: PageId; title: string; depth: number }>;

/** View inputs reach the runtime as data, so the view looks up its `I18n` from the locale itself. */
export type ViewInputs = Readonly<{ locale: Locale; parents: ReadonlyArray<ParentOption> }>;

/**
 * Indents an option by its depth, since a select cannot nest its options. The
 * spaces are non-breaking because a select collapses ordinary ones.
 */
const indented = (option: ParentOption) =>
  `${"\u00A0\u00A0\u00A0".repeat(option.depth)}${option.title}`;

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

export const view = Submodel.defineView<Model, Message, ViewInputs>(
  (model, { locale, parents }, h) => {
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
                          id: titleFieldId,
                          label: i18n._(copy.pageTitle),
                          value: model.title,
                          placeholder: i18n._(copy.titlePlaceholder),
                          maybeDescription: Option.none(),
                          onInput: (value) => Message.UpdatedTitle({ value }),
                        },
                        h,
                      ),
                      selectField(
                        {
                          id: "new-page-parent",
                          label: i18n._(copy.parent),
                          value: Option.getOrElse(model.maybeParentId, () => ""),
                          options: [
                            { value: "", label: i18n._(copy.noParent) },
                            ...parents.map((option) => ({
                              value: option.id,
                              label: indented(option),
                            })),
                          ],
                          onChange: (value) => Message.SelectedParent({ value }),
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
                          isDisabled: isSubmitting || Option.isNone(toNewPage(model)),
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
  },
);
