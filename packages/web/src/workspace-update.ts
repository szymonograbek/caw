import type { Page, PageId, PageWork, PresentAgent } from "@caw/plugin-web/page";
import { PageEntry, WorkspaceEvent } from "@caw/plugin-web/page";
import { Option } from "effect";
import { Update } from "foldkit";
import { modifyFields } from "foldkit/struct";
import * as Chat from "./features/chat/update.ts";
import { OutMessage as DashboardOutMessage } from "./features/dashboard/message.ts";
import type { Message as DashboardMessage } from "./features/dashboard/message.ts";
import * as Dashboard from "./features/dashboard/update.ts";
import { OutMessage as EditorOutMessage } from "./features/pages/editor/message.ts";
import type { Message as EditorMessage } from "./features/pages/editor/message.ts";
import * as Editor from "./features/pages/editor/update.ts";
import { OutMessage as PageListOutMessage } from "./features/pages/list/message.ts";
import type { Message as PageListMessage } from "./features/pages/list/message.ts";
import * as PageListFeature from "./features/pages/list/update.ts";
import { OutMessage as NewPageOutMessage } from "./features/pages/new-page/message.ts";
import type { Message as NewPageMessage } from "./features/pages/new-page/message.ts";
import * as NewPage from "./features/pages/new-page/update.ts";
import { pageRouter, routeLocale } from "./route.ts";
import type { CawApi } from "./runtime/caw-api.ts";
import { LoadAgents, PushUrl } from "./command.ts";
import { Message } from "./message.ts";
import type { Model } from "./model.ts";
import { mainAgentOf } from "./model.ts";

/** One edit to the app's Model with the Commands it starts. */
export type Step = Update.Step<Model, Message, CawApi>;

export const toGotDashboardMessage = (message: DashboardMessage) =>
  Message.GotDashboardMessage({ message });

export const toGotPageListMessage = (message: PageListMessage) =>
  Message.GotPageListMessage({ message });

export const toGotEditorMessage = (message: EditorMessage) => Message.GotEditorMessage({ message });

const toGotNewPageMessage = (message: NewPageMessage) => Message.GotNewPageMessage({ message });

/** Shows the navigation on a narrow screen, where it slides in over the page. */
export const expandSidebar: Step = (model) => ({
  model: modifyFields(model, { sidebar: () => "Expanded" as const }),
});

/** Fills the Main Agent's composer, when its chat is the open one. */
const prefillMainChat =
  (text: string): Step =>
  (model) =>
    Update.foldChildStep({
      update: Chat.prefillDraft(text),
      read: (current: Model) =>
        Option.filter(current.maybeChat, (chat) =>
          Option.exists(mainAgentOf(current), (agent) => agent.id === chat.agentId),
        ),
      write: (current: Model, chat: NonNullable<Option.Option.Value<Model["maybeChat"]>>) =>
        modifyFields(current, { maybeChat: () => Option.some(chat) }),
      toParentMessage: (message) => Message.GotChatMessage({ message }),
    })(model);

const dashboardFold = {
  read: (model: Model) => Option.some(model.dashboard),
  write: (model: Model, dashboard: Model["dashboard"]) =>
    modifyFields(model, { dashboard: () => dashboard }),
  toParentMessage: toGotDashboardMessage,
};

export const foldDashboard = Update.foldChild({
  update: Dashboard.update,
  ...dashboardFold,
  foldOutMessage: DashboardOutMessage.match<Step>({
    ChoseSuggestion: ({ text }) => prefillMainChat(text),
  }),
});

const dashboardChanged = Update.foldChildStep({ update: Dashboard.changed, ...dashboardFold });

const newPageFold = {
  read: (model: Model) => Option.some(model.newPage),
  write: (model: Model, newPage: Model["newPage"]) =>
    modifyFields(model, { newPage: () => newPage }),
  toParentMessage: toGotNewPageMessage,
};

const openNewPage = (maybeParentId: Option.Option<PageId>): Step =>
  Update.foldChildStep({ update: NewPage.open(maybeParentId), ...newPageFold });

const entryOf = (page: Page) =>
  new PageEntry({ id: page.id, title: page.title, parentId: page.parentId, work: page.work });

/** A created Page joins the list and opens. */
const openCreatedPage =
  (page: Page): Step =>
  (model) => ({
    model: modifyFields(model, {
      pageList: (pageList) => PageListFeature.added(pageList, entryOf(page)),
    }),
    commands: [PushUrl({ url: pageRouter({ locale: routeLocale(model.route), pageId: page.id }) })],
  });

export const foldNewPage = Update.foldChild({
  update: NewPage.update,
  ...newPageFold,
  foldOutMessage: NewPageOutMessage.match<Step>({
    CreatedPage: ({ page }) => openCreatedPage(page),
  }),
});

const pageListFold = {
  read: (model: Model) => Option.some(model.pageList),
  write: (model: Model, pageList: Model["pageList"]) =>
    modifyFields(model, { pageList: () => pageList }),
  toParentMessage: toGotPageListMessage,
};

export const foldPageList = Update.foldChild({
  update: PageListFeature.update,
  ...pageListFold,
  foldOutMessage: PageListOutMessage.match<Step>({
    RequestedNewPage: () => openNewPage(Option.none()),
    RequestedNavigation: () => expandSidebar,
  }),
});

const pageListChanged = Update.foldChildStep({ update: PageListFeature.changed, ...pageListFold });

/** The open Page, when it is the one `pageId` names; any open Page when it names none. */
const editorFold = (maybePageId: Option.Option<PageId>) => ({
  read: (model: Model) =>
    Option.filter(model.maybePage, (page) =>
      Option.match(maybePageId, { onNone: () => true, onSome: (pageId) => pageId === page.pageId }),
    ),
  write: (model: Model, page: NonNullable<Option.Option.Value<Model["maybePage"]>>) =>
    modifyFields(model, { maybePage: () => Option.some(page) }),
  toParentMessage: toGotEditorMessage,
});

export const foldEditor = Update.foldChild({
  update: Editor.update,
  ...editorFold(Option.none()),
  foldOutMessage: EditorOutMessage.match<Step>({
    RequestedSubpage: ({ parentId }) => openNewPage(Option.some(parentId)),
    RequestedNavigation: () => expandSidebar,
  }),
});

const editorChanged = (maybePageId: Option.Option<PageId>): Step =>
  Update.foldChildStep({ update: Editor.changedPage, ...editorFold(maybePageId) });

const workChanged =
  (pageId: PageId, work: PageWork): Step =>
  (model) =>
    Update.combine(
      modifyFields(model, {
        pageList: (pageList) => PageListFeature.changedWork(pageList, pageId, work),
      }),
      [
        Update.foldChildStep({
          update: Editor.changedWork(work),
          ...editorFold(Option.some(pageId)),
        }),
      ],
    );

const presenceChanged = (pageId: PageId, present: ReadonlyArray<PresentAgent>): Step =>
  Update.foldChildStep({
    update: Editor.changedPresence(present),
    ...editorFold(Option.some(pageId)),
  });

/** Applies one change Caw announced on the workspace's live stream. */
export const receivedWorkspaceEvent = (event: WorkspaceEvent): Step =>
  WorkspaceEvent.match(event, {
    ChangedPages: () => pageListChanged,
    ChangedPage: ({ pageId }) => editorChanged(Option.some(pageId)),
    ChangedWork: ({ pageId, work }) => workChanged(pageId, work),
    ChangedComments: ({ pageId }) =>
      Update.foldChildStep({ update: Editor.changedComments, ...editorFold(Option.some(pageId)) }),
    ChangedPresence: ({ pageId, present }) => presenceChanged(pageId, present),
    ChangedDashboard: () => dashboardChanged,
    // The list on screen stays until the new one arrives.
    ChangedAgents: (): Step => (model) => ({ model, commands: [LoadAgents()] }),
  });

/** Reads everything the stream may have missed while it was not connected. */
export const reloadWorkspace: Step = (model) =>
  Update.combine(model, [pageListChanged, dashboardChanged, editorChanged(Option.none())]);
