import type { I18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { Option } from "effect";
import { Html } from "effect/ui/html";
import { CommentThread as CommentThreadCard } from "#components/CommentThread";
import { CompactComposer } from "#components/Composer";
import { ActionNotice } from "#components/Notice";
import { problemCopy } from "#domain/apiProblem";
import { translateWith } from "../../../i18n/translate.ts";
import type { Send } from "../domain/commentDrafts.ts";
import { canSend, isSending, Send as Sends } from "../domain/commentDrafts.ts";
import type { PinnedView } from "../domain/commentPanel.ts";
import { PageEditorMessage } from "./pageEditorMessage.ts";

const copy = {
  newComment: msg`New comment`,
  composerLabel: msg`Comment on the selected text`,
  composerPlaceholder: msg`Add a comment`,
  send: msg`Comment`,
  sending: msg`Sending…`,
  sendFailed: msg({ message: "Your comment was not sent. {reason}" }),
  sendAgain: msg`Send again`,
};

type H = Html.H<PageEditorMessage>;

export const NewCommentField = Html.ref("NewCommentField", "textarea");

const sendProblem = (h: H, send: Send, onAction: PageEditorMessage, i18n: I18n) =>
  Sends.match(send, {
    Writing: () => null,
    Sending: () => null,
    Failed: ({ problem }) =>
      ActionNotice(h, {
        text: translateWith(i18n, copy.sendFailed, { reason: i18n._(problemCopy[problem]) }),
        tone: "Problem",
        actionLabel: i18n._(copy.sendAgain),
        onAction,
      }),
  });

/** The card of a comment the person is writing on selected text, before it is a thread. */
export const NewCommentView = (
  h: H,
  view: Extract<PinnedView, { readonly _tag: "NewComment" }>,
  i18n: I18n,
) =>
  CommentThreadCard(h, {
    maybeRef: Option.none(),
    label: i18n._(copy.newComment),
    quote: view.anchor.quote,
    actions: null,
    maybeNote: Option.none(),
    comments: [],
    maybeStatus: isSending(view.send) ? Option.some(i18n._(copy.sending)) : Option.none(),
    footer: [
      CompactComposer(h, {
        key: "new-comment",
        maybeRef: Option.some(NewCommentField),
        label: i18n._(copy.composerLabel),
        placeholder: i18n._(copy.composerPlaceholder),
        value: view.text,
        onInput: (value) => PageEditorMessage.UpdatedComment({ value }),
        onSubmit: PageEditorMessage.SubmittedComment(),
        action: "Send",
        actionLabel: i18n._(copy.send),
        onAction: PageEditorMessage.SubmittedComment(),
        isActionEnabled: canSend(view.send, view.text),
      }),
      sendProblem(h, view.send, PageEditorMessage.SubmittedComment(), i18n),
    ],
    maybeOnSelect: Option.none(),
  }).key("new-comment");
