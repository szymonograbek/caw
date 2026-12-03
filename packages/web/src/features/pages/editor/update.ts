import type { Page, PageId, PageWork, PresentAgent } from "@caw/plugin-web/page";
import { Option } from "effect";
import { Update } from "foldkit";
import { modifyFields } from "foldkit/struct";
import type { ApiProblem } from "../../../runtime/api-problem.ts";
import type { CawApi } from "../../../runtime/caw-api.ts";
import type { RefreshStep } from "../../../shared/refresh.ts";
import { Refresh, requestRefresh, settleRefresh } from "../../../shared/refresh.ts";
import type { Message as CommentsMessage } from "../comments/message.ts";
import * as Comments from "../comments/update.ts";
import { CancelLoadPage, LoadPage, SavePage } from "./command.ts";
import { Message, OutMessage } from "./message.ts";
import type { Document, Model } from "./model.ts";
import { Draft, PageState } from "./model.ts";

type UpdateReturn = Update.ReturnWithOutMessage<Model, Message, OutMessage, CawApi>;

type Return = Update.Return<Model, Message, CawApi>;

type DocumentReturn = Update.Return<Document, Message, CawApi>;

const toGotCommentsMessage = (message: CommentsMessage) => Message.GotCommentsMessage({ message });

/** Opens a Page: it shows once its content has loaded, its comments once they have. */
export const init = (pageId: PageId): Return => {
  const opened = Update.foldChildInit(Comments.init(pageId), {
    toParentModel: (comments): Model => ({ pageId, state: PageState.Loading(), comments }),
    toParentMessage: toGotCommentsMessage,
  });

  return { model: opened.model, commands: [LoadPage({ pageId }), ...(opened.commands ?? [])] };
};

const commentsFold = {
  read: (model: Model) => Option.some(model.comments),
  write: (model: Model, comments: Model["comments"]) =>
    modifyFields(model, { comments: () => comments }),
  toParentMessage: toGotCommentsMessage,
};

const foldComments = Update.foldChild({ update: Comments.update, ...commentsFold });

/** Caw changed a thread on the Page. */
export const changedComments = Update.foldChildStep({ update: Comments.changed, ...commentsFold });

const openDocument = (page: Page): Document => ({
  title: page.title,
  parentId: page.parentId,
  work: page.work,
  present: page.present,
  draft: Draft.Synced({ text: page.content, reload: Refresh.Idle() }),
});

/** Applies `handle` to the open Page; before it has loaded there is nothing to change. */
const inDocument = (model: Model, handle: (document: Document) => DocumentReturn): Return =>
  PageState.match(model.state, {
    Loading: () => ({ model }),
    Failed: () => ({ model }),
    Open: ({ document }) => {
      const handled = handle(document);

      return {
        ...handled,
        model: modifyFields(model, { state: () => PageState.Open({ document: handled.model }) }),
      };
    },
  });

const withDraft = (document: Document, draft: Draft) =>
  modifyFields(document, { draft: () => draft });

/** Reloads the Page while it is `Synced`, at most one load at a time. */
const reloadStep = (
  pageId: PageId,
  document: Document,
  text: string,
  step: RefreshStep,
): DocumentReturn => {
  const next = withDraft(document, Draft.Synced({ text, reload: step.refresh }));

  if (!step.shouldLoad) {
    return { model: next };
  }

  return { model: next, commands: [LoadPage({ pageId })] };
};

/** A loaded Page lands on screen only while nothing the person typed is waiting. */
const reloaded = (pageId: PageId, page: Page) => (document: Document) =>
  Draft.match<DocumentReturn>(document.draft, {
    Synced: ({ reload }) =>
      Refresh.guards.Idle(reload)
        ? { model: document }
        : reloadStep(
            pageId,
            modifyFields(document, {
              title: () => page.title,
              work: () => page.work,
              present: () => page.present,
            }),
            page.content,
            settleRefresh(reload),
          ),
    Unsaved: () => ({ model: document }),
    Saving: () => ({ model: document }),
    SaveFailed: () => ({ model: document }),
  });

const reloadFailed = (pageId: PageId) => (document: Document) =>
  Draft.match<DocumentReturn>(document.draft, {
    Synced: ({ text, reload }) => reloadStep(pageId, document, text, settleRefresh(reload)),
    Unsaved: () => ({ model: document }),
    Saving: () => ({ model: document }),
    SaveFailed: () => ({ model: document }),
  });

/** A reload still in flight once the person starts typing is cancelled, so it cannot land later. */
const cancelReload = (pageId: PageId, reload: Refresh): Update.Commands<Message, CawApi> =>
  Refresh.guards.Idle(reload) ? [] : [CancelLoadPage(pageId)];

const typed = (pageId: PageId, value: string) => (document: Document) =>
  Draft.match<DocumentReturn>(document.draft, {
    Synced: ({ text, reload }) =>
      value === text
        ? { model: document }
        : {
            model: withDraft(document, Draft.Unsaved({ base: text, draft: value })),
            commands: cancelReload(pageId, reload),
          },
    Unsaved: ({ base }) => ({
      model: withDraft(document, Draft.Unsaved({ base, draft: value })),
    }),
    Saving: ({ base, sent }) => ({
      model: withDraft(document, Draft.Saving({ base, sent, draft: value })),
    }),
    SaveFailed: ({ base }) => ({
      model: withDraft(document, Draft.Unsaved({ base, draft: value })),
    }),
  });

const startSave = (pageId: PageId, document: Document, base: string, text: string) => ({
  model: withDraft(document, Draft.Saving({ base, sent: text, draft: text })),
  commands: [SavePage({ pageId, base, text })],
});

/**
 * Caw answered the save with the merged Page. If the person typed nothing
 * since, the merged text replaces theirs; otherwise their newer text stays,
 * and its base becomes the text that was sent, which Caw now holds merged.
 */
const saved = (page: Page) => (document: Document) =>
  Draft.match<DocumentReturn>(document.draft, {
    Synced: () => ({ model: document }),
    Unsaved: () => ({ model: document }),
    Saving: ({ sent, draft }) => ({
      model: modifyFields(document, {
        title: () => page.title,
        work: () => page.work,
        present: () => page.present,
        draft: () =>
          draft === sent
            ? Draft.Synced({ text: page.content, reload: Refresh.Idle() })
            : Draft.Unsaved({ base: sent, draft }),
      }),
    }),
    SaveFailed: () => ({ model: document }),
  });

const saveFailed = (problem: ApiProblem) => (document: Document) =>
  Draft.match<DocumentReturn>(document.draft, {
    Synced: () => ({ model: document }),
    Unsaved: () => ({ model: document }),
    Saving: ({ base, draft }) => ({
      model: withDraft(document, Draft.SaveFailed({ base, draft, problem })),
    }),
    SaveFailed: () => ({ model: document }),
  });

/**
 * What to send when the person leaves the Page with text not yet saved, so
 * leaving never loses it. Its answer reaches no open Page, which is fine.
 */
export const flush = (model: Model): Update.Commands<Message, CawApi> =>
  PageState.match(model.state, {
    Loading: () => [],
    Failed: () => [],
    Open: ({ document }) =>
      Draft.match(document.draft, {
        Synced: () => [],
        Unsaved: ({ base, draft }) => [SavePage({ pageId: model.pageId, base, text: draft })],
        Saving: () => [],
        SaveFailed: ({ base, draft }) => [SavePage({ pageId: model.pageId, base, text: draft })],
      }),
  });

/**
 * Caw changed the Page: it reloads while the person has nothing waiting to be
 * saved. Otherwise their next save merges the change, and its answer shows it.
 */
export const changedPage: Update.Step<Model, Message, CawApi> = (model) =>
  inDocument(model, (document) =>
    Draft.match<DocumentReturn>(document.draft, {
      Synced: ({ text, reload }) =>
        reloadStep(model.pageId, document, text, requestRefresh(reload)),
      Unsaved: () => ({ model: document }),
      Saving: () => ({ model: document }),
      SaveFailed: () => ({ model: document }),
    }),
  );

/** Who is busy with the Page changed. */
export const changedWork =
  (work: PageWork): Update.Step<Model, Message, CawApi> =>
  (model) =>
    inDocument(model, (document) => ({ model: modifyFields(document, { work: () => work }) }));

/** The Agents looking at the Page changed. */
export const changedPresence =
  (present: ReadonlyArray<PresentAgent>): Update.Step<Model, Message, CawApi> =>
  (model) =>
    inDocument(model, (document) => ({
      model: modifyFields(document, { present: () => present }),
    }));

const forThisPage = (model: Model, pageId: PageId, handle: () => Return): Return =>
  pageId === model.pageId ? handle() : { model };

export const update = (model: Model, message: Message): UpdateReturn =>
  Message.match<UpdateReturn>(message, {
    SucceededLoadPage: ({ page }) =>
      forThisPage(model, page.id, () =>
        PageState.match(model.state, {
          Loading: () => ({
            model: modifyFields(model, {
              state: () => PageState.Open({ document: openDocument(page) }),
            }),
          }),
          Failed: () => ({ model }),
          Open: () => inDocument(model, reloaded(model.pageId, page)),
        }),
      ),
    FailedLoadPage: ({ pageId, problem }) =>
      forThisPage(model, pageId, () =>
        PageState.match(model.state, {
          Loading: () => ({
            model: modifyFields(model, { state: () => PageState.Failed({ problem }) }),
          }),
          Failed: () => ({ model }),
          Open: () => inDocument(model, reloadFailed(model.pageId)),
        }),
      ),
    CompletedCancelLoadPage: () => ({ model }),
    ClickedRetryLoad: () =>
      PageState.guards.Failed(model.state)
        ? {
            model: modifyFields(model, { state: () => PageState.Loading() }),
            commands: [LoadPage({ pageId: model.pageId })],
          }
        : { model },
    UpdatedDraft: ({ value }) => inDocument(model, typed(model.pageId, value)),
    ElapsedSaveDelay: () =>
      inDocument(model, (document) =>
        Draft.match<DocumentReturn>(document.draft, {
          Synced: () => ({ model: document }),
          Unsaved: ({ base, draft }) => startSave(model.pageId, document, base, draft),
          Saving: () => ({ model: document }),
          SaveFailed: () => ({ model: document }),
        }),
      ),
    SucceededSavePage: ({ page }) =>
      forThisPage(model, page.id, () => inDocument(model, saved(page))),
    FailedSavePage: ({ pageId, problem }) =>
      forThisPage(model, pageId, () => inDocument(model, saveFailed(problem))),
    ClickedRetrySave: () =>
      inDocument(model, (document) =>
        Draft.match<DocumentReturn>(document.draft, {
          Synced: () => ({ model: document }),
          Unsaved: () => ({ model: document }),
          Saving: () => ({ model: document }),
          SaveFailed: ({ base, draft }) => startSave(model.pageId, document, base, draft),
        }),
      ),
    ClickedAddSubpage: () => ({
      model,
      outMessage: OutMessage.RequestedSubpage({ parentId: model.pageId }),
    }),
    ClickedMenu: () => ({ model, outMessage: OutMessage.RequestedNavigation() }),
    ChangedPage: () => changedPage(model),
    ChangedWork: ({ work }) => changedWork(work)(model),
    ChangedPresence: ({ present }) => changedPresence(present)(model),
    RequestedComment: ({ anchor }) =>
      Update.foldChildStep({ update: Comments.requestedComment(anchor), ...commentsFold })(model),
    ClickedHighlight: ({ threadId }) =>
      Update.foldChildStep({ update: Comments.clickedHighlight(threadId), ...commentsFold })(model),
    PlacedHighlights: ({ detached }) =>
      Update.foldChildStep({ update: Comments.placedHighlights(detached), ...commentsFold })(model),
    GotCommentsMessage: ({ message: commentsMessage }) => foldComments(model, commentsMessage),
  });
