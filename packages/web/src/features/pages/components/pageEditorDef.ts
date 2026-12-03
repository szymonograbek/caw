import { ThreadId } from "@caw/plugin-web/page-comment";
import { Option, Schema } from "effect";
import { Html } from "effect/ui/html";
import { GetPage } from "#queries/GetPage";
import { ListAgents } from "#queries/ListAgents";
import { ListCommentThreads } from "#queries/ListCommentThreads";
import { ListPages } from "#queries/ListPages";
import { LocaleSchema } from "../../../i18n/localePrefix.ts";
import { ReplyDraft, StatusChange } from "../domain/commentDrafts.ts";
import { CommentPanel } from "../domain/commentPanel.ts";
import { EditorPage, OpenedPage, savedPageId } from "../domain/editorPage.ts";
import { PageEditorEvents, PageEditorMessage } from "./pageEditorMessage.ts";

/** What a saved Page's queries load; a draft loads nothing. */
const pageArgs = (page: EditorPage) =>
  Option.match(savedPageId(page), {
    onNone: () => undefined,
    onSome: (pageId) => ({ pageId }),
  });

/**
 * The Page editor's props, Model, messages and queries. The update slices for the Page and for
 * its comments, each in its own file, are typed against it, and `PageEditor.ts` finishes it.
 */
export const PageEditorDef = Html.component({
  name: "PageEditor",
  props: Schema.Struct({
    locale: LocaleSchema,
    /** Read once, when the editor opens: from then on the Model owns which Page it is. */
    initialPage: OpenedPage,
    mainAgentName: Schema.String,
  }),
  model: Schema.Struct({
    page: EditorPage,
    panel: CommentPanel,
    replies: Schema.Array(ReplyDraft),
    statusChanges: Schema.Array(StatusChange),
    detached: Schema.Array(ThreadId),
  }),
  message: PageEditorMessage,
  events: PageEditorEvents,
  queries: {
    page: { query: GetPage, args: ({ model }) => pageArgs(model.page) },
    threads: { query: ListCommentThreads, args: ({ model }) => pageArgs(model.page) },
    pages: { query: ListPages, args: () => ({}) },
    agents: { query: ListAgents, args: () => ({}) },
  },
});
