import { DashboardView } from "@caw/plugin-web/dashboard-node";
import { PageId, PageWork, WorkspaceEvent } from "@caw/plugin-web/page";
import { Dialog } from "@foldkit/ui";
import { AgentDescription } from "@gloaming/caw-plugin-sdk/agent";
import { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { Option } from "effect";
import { Command, given, message, model, story } from "foldkit/story";
import { fromString } from "foldkit/url";
import { describe, expect, test } from "vitest";
import { LoadHistory, ScrollToNewest, WaitForLoadingGrace } from "./features/chat/command.ts";
import {
  Connection,
  Outbox,
  Page as ChatPage,
  SessionRequest,
  Turn,
} from "./features/chat/model.ts";
import { Message as ChatMessage } from "./features/chat/message.ts";
import { LoadDashboard } from "./features/dashboard/command.ts";
import { Message as DashboardMessage } from "./features/dashboard/message.ts";
import { Board } from "./features/dashboard/model.ts";
import { CreateAgent } from "./features/new-agent/command.ts";
import { Message as NewAgentMessage } from "./features/new-agent/message.ts";
import { LoadThreads } from "./features/pages/comments/command.ts";
import { thread } from "./features/pages/comments/comment-fixture.ts";
import { Message as CommentsMessage } from "./features/pages/comments/message.ts";
import { Threads } from "./features/pages/comments/model.ts";
import { LoadPage, SavePage } from "./features/pages/editor/command.ts";
import { Message as EditorMessage } from "./features/pages/editor/message.ts";
import { Draft, PageState } from "./features/pages/editor/model.ts";
import type { Model as EditorModel } from "./features/pages/editor/model.ts";
import { LoadPages } from "./features/pages/list/command.ts";
import { Message as PageListMessage } from "./features/pages/list/message.ts";
import { entriesOf, PageList } from "./features/pages/list/model.ts";
import { CreatePage } from "./features/pages/new-page/command.ts";
import { Message as NewPageMessage } from "./features/pages/new-page/message.ts";
import {
  entry,
  openPage,
  page,
  pageId,
  shopping,
  syncedPage,
} from "./features/pages/page-fixture.ts";
import { Refresh } from "./shared/refresh.ts";
import { LoadAgents, LoadMainAgent, PushUrl } from "./command.ts";
import { Message } from "./message.ts";
import type { Model } from "./model.ts";
import { AgentList, ChatSheet, MainAgent, WorkspaceFeed } from "./model.ts";
import { AppRoute } from "./route.ts";
import { init, update } from "./update.ts";

const atlas = {
  id: AgentId.make("0b6f1d0e-6a4f-4c8e-9a51-6f0e2c1b7d3a"),
  name: "Atlas",
  handle: "atlas",
  description: Option.none(),
};

const caw = {
  id: AgentId.make("7d0c4b6e-1f2a-4c3d-8e9f-0a1b2c3d4e5f"),
  name: "Caw",
  handle: "caw",
  description: Option.none(),
};

const urlOf = (path: string) =>
  Option.getOrElse(fromString(`http://localhost${path}`), () => expect.fail(path));

/** The app as it starts on `path`, before any of its first loads answered. */
const startedOn = (path: string): Model => init(urlOf(path)).model;

const home = (agentList: AgentList): Model => ({ ...startedOn("/"), agentList });

const homelab = entry(pageId, "Homelab PC research", Option.none());

/** The open Page at `editor`, listed among the Pages. */
const onPage = (editor: EditorModel): Model => ({
  ...startedOn(`/pages/${pageId}`),
  pageList: { list: PageList.Loaded({ entries: [homelab] }), refresh: Refresh.Idle() },
  maybePage: Option.some(editor),
});

const workOf = (app: Model) =>
  Option.map(app.maybePage, (editor) =>
    PageState.match(editor.state, {
      Loading: () => expect.fail("the Page is still loading"),
      Failed: () => expect.fail("the Page failed to load"),
      Open: ({ document }) => document.work,
    }),
  );

const presentOn = (app: Model) =>
  Option.map(app.maybePage, (editor) =>
    PageState.match(editor.state, {
      Loading: () => expect.fail("the Page is still loading"),
      Failed: () => expect.fail("the Page failed to load"),
      Open: ({ document }) => document.present,
    }),
  );

const emptyConversation = {
  messages: [],
  draft: "",
  outbox: Outbox.Empty(),
  turn: Turn.Idle(),
  connection: Connection.Live(),
  sessionRequest: SessionRequest.None(),
  maybeNotice: Option.none(),
};

const toNewAgent = (newAgentMessage: NewAgentMessage) =>
  Message.GotNewAgentMessage({ message: newAgentMessage });

const toNewPage = (newPageMessage: NewPageMessage) =>
  Message.GotNewPageMessage({ message: newPageMessage });

const emptyDashboard = DashboardView.cases.Empty.make({});

const received = (event: WorkspaceEvent) => Message.ReceivedWorkspaceEvent({ event });

describe("Home", () => {
  test("Home opens no chat once Caw names the Main Agent: the Dashboard has the page to itself", () => {
    story(
      update,
      given(home(AgentList.Loading())),
      message(Message.SucceededLoadAgents({ agents: [caw, atlas] })),
      Command.expectNone(),
      message(Message.SucceededLoadMainAgent({ agent: caw })),
      Command.expectNone(),
      model((app) => {
        expect(app.route).toEqual(AppRoute.Home({ locale: "en" }));
        expect(Option.isNone(app.maybeChat)).toBe(true);
      }),
    );
  });

  test("a Main Agent Caw did not name is asked for again with the Agents", () => {
    story(
      update,
      given({
        ...home(AgentList.Loaded({ agents: [] })),
        mainAgent: MainAgent.Failed({ problem: "Unavailable" }),
      }),
      message(Message.ClickedRetryAgents()),
      Command.expectExact(LoadAgents(), LoadMainAgent()),
      Command.resolve(LoadAgents, Message.SucceededLoadAgents({ agents: [caw] })),
      Command.resolve(LoadMainAgent, Message.FailedLoadMainAgent({ problem: "Unavailable" })),
      model((app) => expect(app.mainAgent).toEqual(MainAgent.Failed({ problem: "Unavailable" }))),
    );
  });
});

/** The Pages list, with Atlas in the crew. */
const onPages = (): Model => ({
  ...home(AgentList.Loaded({ agents: [atlas] })),
  route: AppRoute.Pages({ locale: "en" }),
});

describe("the crew and the chat sheet", () => {
  test("a crow opens its Agent's chat in the sheet, and pressing it again closes it", () => {
    story(
      update,
      given(onPages()),
      message(Message.ClickedCrewMate({ agentId: atlas.id })),
      Command.expectExact(LoadHistory({ agentId: atlas.id }), WaitForLoadingGrace()),
      Command.resolve(LoadHistory, ChatMessage.SucceededLoadHistory({ messages: [] })),
      Command.resolve(ScrollToNewest, ChatMessage.CompletedScrollToNewest()),
      Command.resolve(WaitForLoadingGrace, ChatMessage.ElapsedLoadingGrace()),
      model((app) => {
        expect(app.chatSheet).toEqual(ChatSheet.Open({ agentId: atlas.id }));
        expect(Option.map(app.maybeChat, (chat) => chat.agentId)).toEqual(Option.some(atlas.id));
      }),
      message(Message.ClickedCrewMate({ agentId: atlas.id })),
      model((app) => {
        expect(app.chatSheet).toEqual(ChatSheet.Closed());
        expect(Option.isNone(app.maybeChat)).toBe(true);
      }),
    );
  });

  test("the chat's own close button closes the sheet", () => {
    story(
      update,
      given(onPages()),
      message(Message.ClickedCrewMate({ agentId: atlas.id })),
      Command.resolve(LoadHistory, ChatMessage.SucceededLoadHistory({ messages: [] })),
      Command.resolve(ScrollToNewest, ChatMessage.CompletedScrollToNewest()),
      Command.resolve(WaitForLoadingGrace, ChatMessage.ElapsedLoadingGrace()),
      message(Message.GotChatMessage({ message: ChatMessage.ClickedClose() })),
      model((app) => expect(app.chatSheet).toEqual(ChatSheet.Closed())),
    );
  });

  test("going Home closes the sheet: Home keeps the Dashboard to itself", () => {
    story(
      update,
      given(onPages()),
      message(Message.ClickedCrewMate({ agentId: atlas.id })),
      Command.resolve(LoadHistory, ChatMessage.SucceededLoadHistory({ messages: [] })),
      Command.resolve(ScrollToNewest, ChatMessage.CompletedScrollToNewest()),
      Command.resolve(WaitForLoadingGrace, ChatMessage.ElapsedLoadingGrace()),
      message(Message.ChangedUrl({ url: urlOf("/") })),
      Command.expectNone(),
      model((app) => {
        expect(app.chatSheet).toEqual(ChatSheet.Closed());
        expect(Option.isNone(app.maybeChat)).toBe(true);
      }),
    );
  });

  test("opening the full chat closes the sheet and keeps the conversation as it was", () => {
    story(
      update,
      given(onPages()),
      message(Message.ClickedCrewMate({ agentId: atlas.id })),
      Command.resolve(LoadHistory, ChatMessage.SucceededLoadHistory({ messages: [] })),
      Command.resolve(ScrollToNewest, ChatMessage.CompletedScrollToNewest()),
      Command.resolve(WaitForLoadingGrace, ChatMessage.ElapsedLoadingGrace()),
      message(Message.ChangedUrl({ url: urlOf(`/agents/${atlas.id}`) })),
      Command.expectNone(),
      model((app) => {
        expect(app.chatSheet).toEqual(ChatSheet.Closed());
        expect(Option.map(app.maybeChat, (chat) => chat.agentId)).toEqual(Option.some(atlas.id));
      }),
    );
  });

  test("the empty Dashboard's suggestion goes to the Main Agent's page with it in the composer", () => {
    story(
      update,
      given({
        ...home(AgentList.Loaded({ agents: [caw, atlas] })),
        mainAgent: MainAgent.Loaded({ agent: caw }),
      }),
      message(
        Message.GotDashboardMessage({
          message: DashboardMessage.ClickedSuggestion({ text: "Build my dashboard" }),
        }),
      ),
      Command.expectExact(
        LoadHistory({ agentId: caw.id }),
        WaitForLoadingGrace(),
        PushUrl({ url: `/agents/${caw.id}` }),
      ),
      Command.resolve(PushUrl, Message.CompletedNavigate()),
      Command.resolve(LoadHistory, ChatMessage.SucceededLoadHistory({ messages: [] })),
      Command.resolve(ScrollToNewest, ChatMessage.CompletedScrollToNewest()),
      Command.resolve(WaitForLoadingGrace, ChatMessage.ElapsedLoadingGrace()),
      message(Message.ChangedUrl({ url: urlOf(`/agents/${caw.id}`) })),
      Command.expectNone(),
      model((app) => {
        expect(app.chatSheet).toEqual(ChatSheet.Closed());

        const draft = Option.flatMap(app.maybeChat, (chat) =>
          ChatPage.guards.Open(chat.page)
            ? Option.some(chat.page.conversation.draft)
            : Option.none(),
        );

        expect(draft).toEqual(Option.some("Build my dashboard"));
      }),
    );
  });

  test("on Home, a crow goes to that Agent's page instead of opening a sheet", () => {
    story(
      update,
      given(home(AgentList.Loaded({ agents: [atlas] }))),
      message(Message.ClickedCrewMate({ agentId: atlas.id })),
      Command.expectExact(PushUrl({ url: `/agents/${atlas.id}` })),
      Command.resolve(PushUrl, Message.CompletedNavigate()),
      model((app) => expect(app.chatSheet).toEqual(ChatSheet.Closed())),
    );
  });

  test("on an Agent's own page, a crow goes to that Agent's page instead", () => {
    story(
      update,
      given({ ...onPages(), route: AppRoute.Agent({ locale: "en", agentId: caw.id }) }),
      message(Message.ClickedCrewMate({ agentId: atlas.id })),
      Command.expectExact(PushUrl({ url: `/agents/${atlas.id}` })),
      Command.resolve(PushUrl, Message.CompletedNavigate()),
      model((app) => expect(app.chatSheet).toEqual(ChatSheet.Closed())),
    );
  });
});

describe("the workspace's live stream", () => {
  test("who works on a Page shows in the list and on the open Page", () => {
    const working = PageWork.cases.Working.make({ agentId: shopping.id, agentName: shopping.name });

    story(
      update,
      given(onPage(syncedPage("Find a GPU."))),
      message(received(WorkspaceEvent.cases.ChangedWork.make({ pageId, work: working }))),
      Command.expectNone(),
      model((app) => {
        expect(entriesOf(app.pageList).map((listed) => listed.work)).toEqual([working]);
        expect(workOf(app)).toEqual(Option.some(working));
      }),
    );
  });

  test("Agents arriving on the open Page show on it, and those on another Page do not", () => {
    const here = [{ agentId: shopping.id, agentName: shopping.name }];
    const elsewhere = [{ agentId: caw.id, agentName: caw.name }];

    story(
      update,
      given(onPage(syncedPage("Find a GPU."))),
      message(
        received(
          WorkspaceEvent.cases.ChangedPresence.make({
            pageId: PageId.make("other"),
            present: elsewhere,
          }),
        ),
      ),
      model((app) => expect(presentOn(app)).toEqual(Option.some([]))),
      message(received(WorkspaceEvent.cases.ChangedPresence.make({ pageId, present: here }))),
      Command.expectNone(),
      model((app) => expect(presentOn(app)).toEqual(Option.some(here))),
      message(received(WorkspaceEvent.cases.ChangedPresence.make({ pageId, present: [] }))),
      model((app) => expect(presentOn(app)).toEqual(Option.some([]))),
    );
  });

  test("an Agent added outside the app is listed without blanking the sidebar", () => {
    story(
      update,
      given({
        ...onPage(syncedPage("Find a GPU.")),
        agentList: AgentList.Loaded({ agents: [caw] }),
      }),
      message(received(WorkspaceEvent.cases.ChangedAgents.make({}))),
      Command.expectExact(LoadAgents()),
      model((app) => expect(AgentList.guards.Loaded(app.agentList)).toBe(true)),
      Command.resolve(LoadAgents, Message.SucceededLoadAgents({ agents: [caw, shopping] })),
      model((app) => expect(app.agentList).toEqual(AgentList.Loaded({ agents: [caw, shopping] }))),
    );
  });

  test("a change to the open Page reloads it, and a change to another Page does not", () => {
    story(
      update,
      given(onPage(syncedPage("Find a GPU."))),
      message(received(WorkspaceEvent.cases.ChangedPage.make({ pageId: PageId.make("other") }))),
      Command.expectNone(),
      message(received(WorkspaceEvent.cases.ChangedPage.make({ pageId }))),
      Command.expectExact(LoadPage({ pageId })),
      Command.resolve(
        LoadPage,
        EditorMessage.SucceededLoadPage({ page: page("Find a GPU.\n\n- RTX") }),
      ),
      model((app) =>
        expect(app.maybePage).toEqual(Option.some(syncedPage("Find a GPU.\n\n- RTX"))),
      ),
    );
  });

  test("a change to the open Page's comments reloads them, and one on another Page does not", () => {
    const editor = syncedPage("Find a GPU.");

    const withThreads = {
      ...editor,
      comments: {
        ...editor.comments,
        threads: Threads.Loaded({ threads: [], reload: Refresh.Idle() }),
      },
    };

    story(
      update,
      given(onPage(withThreads)),
      message(
        received(WorkspaceEvent.cases.ChangedComments.make({ pageId: PageId.make("other") })),
      ),
      Command.expectNone(),
      message(received(WorkspaceEvent.cases.ChangedComments.make({ pageId }))),
      Command.expectExact(LoadThreads({ pageId })),
      Command.resolve(
        LoadThreads,
        CommentsMessage.SucceededLoadThreads({ pageId, threads: [thread()] }),
      ),
      model((app) =>
        expect(Option.map(app.maybePage, (open) => open.comments.threads)).toEqual(
          Option.some(Threads.Loaded({ threads: [thread()], reload: Refresh.Idle() })),
        ),
      ),
    );
  });

  test("a connection that comes back after it was lost reads everything again", () => {
    story(
      update,
      given({
        ...home(AgentList.Loaded({ agents: [] })),
        workspaceFeed: WorkspaceFeed.Live(),
        dashboard: { board: Board.Loaded({ view: emptyDashboard }), refresh: Refresh.Idle() },
        pageList: { list: PageList.Loaded({ entries: [] }), refresh: Refresh.Idle() },
      }),
      message(Message.LostWorkspaceFeed()),
      message(Message.ConnectedWorkspaceFeed()),
      Command.expectExact(LoadPages(), LoadDashboard()),
      Command.resolve(LoadPages, PageListMessage.SucceededLoadPages({ entries: [homelab] })),
      Command.resolve(
        LoadDashboard,
        DashboardMessage.FailedLoadDashboard({ problem: "Unavailable" }),
      ),
      model((app) => {
        expect(app.workspaceFeed).toEqual(WorkspaceFeed.Live());
        expect(entriesOf(app.pageList)).toEqual([homelab]);
      }),
    );
  });

  test("the first connection reads nothing again, since the first loads are still in flight", () => {
    story(
      update,
      given(home(AgentList.Loaded({ agents: [] }))),
      message(Message.ConnectedWorkspaceFeed()),
      Command.expectNone(),
    );
  });
});

describe("Pages", () => {
  test("a Page created from the Pages index joins the list and opens", () => {
    const created = page("");

    story(
      update,
      given({
        ...startedOn("/pages"),
        pageList: { list: PageList.Loaded({ entries: [] }), refresh: Refresh.Idle() },
      }),
      message(Message.GotPageListMessage({ message: PageListMessage.ClickedNewPage() })),
      Command.resolve(Dialog.ShowDialog, Dialog.Message.SucceededShowDialog()),
      message(toNewPage(NewPageMessage.UpdatedTitle({ value: "Homelab PC research" }))),
      message(toNewPage(NewPageMessage.SubmittedForm())),
      Command.expectHas(
        CreatePage({ page: { title: "Homelab PC research", parentId: Option.none() } }),
      ),
      Command.resolve(CreatePage, NewPageMessage.SucceededCreatePage({ page: created })),
      Command.expectHas(PushUrl({ url: `/pages/${pageId}` })),
      Command.resolve(PushUrl, Message.CompletedNavigate()),
      Command.resolve(Dialog.CloseDialog, Dialog.Message.CompletedCloseDialog()),
      model((app) => expect(entriesOf(app.pageList).map((listed) => listed.id)).toEqual([pageId])),
    );
  });

  test("leaving a Page with unsaved text saves it on the way out", () => {
    story(
      update,
      given(onPage(openPage(Draft.Unsaved({ base: "", draft: "Find a GPU." })))),
      message(Message.ChangedUrl({ url: urlOf("/pages") })),
      Command.expectExact(SavePage({ pageId, base: "", text: "Find a GPU." })),
      Command.resolve(SavePage, EditorMessage.SucceededSavePage({ page: page("Find a GPU.") })),
      model((app) => expect(app.maybePage).toEqual(Option.none())),
    );
  });

  test("leaving a Page with nothing to save sends nothing", () => {
    story(
      update,
      given(onPage(syncedPage("Find a GPU."))),
      message(Message.ChangedUrl({ url: urlOf("/pages") })),
      Command.expectNone(),
    );
  });
});

describe("agents", () => {
  test("creating an agent through the dialog lists it and opens its chat", () => {
    story(
      update,
      given(home(AgentList.Loaded({ agents: [] }))),
      message(Message.ClickedNewAgent()),
      Command.resolve(Dialog.ShowDialog, Dialog.Message.SucceededShowDialog()),
      message(toNewAgent(NewAgentMessage.UpdatedName({ value: "  Atlas " }))),
      message(toNewAgent(NewAgentMessage.SubmittedForm())),
      Command.expectHas(
        CreateAgent({
          agent: { name: "Atlas", purpose: Option.none(), description: Option.none() },
        }),
      ),
      Command.resolve(CreateAgent, NewAgentMessage.SucceededCreateAgent({ agent: atlas })),
      Command.expectHas(PushUrl({ url: `/agents/${atlas.id}` })),
      Command.resolve(PushUrl, Message.CompletedNavigate()),
      Command.resolve(Dialog.CloseDialog, Dialog.Message.CompletedCloseDialog()),
      model((app) => {
        expect(app.agentList).toEqual(AgentList.Loaded({ agents: [atlas] }));
        expect(app.newAgent.name).toBe("");
      }),
    );
  });

  test("the dialog sends the trimmed description, and holds back one Caw would refuse", () => {
    story(
      update,
      given(home(AgentList.Loaded({ agents: [] }))),
      message(Message.ClickedNewAgent()),
      Command.resolve(Dialog.ShowDialog, Dialog.Message.SucceededShowDialog()),
      message(toNewAgent(NewAgentMessage.UpdatedName({ value: "Atlas" }))),
      message(toNewAgent(NewAgentMessage.UpdatedDescription({ value: "x".repeat(201) }))),
      message(toNewAgent(NewAgentMessage.SubmittedForm())),
      Command.expectNone(),
      message(toNewAgent(NewAgentMessage.UpdatedDescription({ value: "  Plans my week " }))),
      message(toNewAgent(NewAgentMessage.SubmittedForm())),
      Command.expectHas(
        CreateAgent({
          agent: {
            name: "Atlas",
            purpose: Option.none(),
            description: Option.some(AgentDescription.make("Plans my week")),
          },
        }),
      ),
      Command.resolve(CreateAgent, NewAgentMessage.FailedCreateAgent({ problem: "Unavailable" })),
    );
  });

  test("reaching an agent's path opens its chat", () => {
    story(
      update,
      given(home(AgentList.Loaded({ agents: [atlas] }))),
      message(Message.ChangedUrl({ url: urlOf(`/agents/${atlas.id}`) })),
      Command.expectExact(LoadHistory({ agentId: atlas.id }), WaitForLoadingGrace()),
      Command.resolve(LoadHistory, ChatMessage.FailedLoadHistory({ problem: "NotFound" })),
      Command.resolve(WaitForLoadingGrace, ChatMessage.ElapsedLoadingGrace()),
      model((app) => {
        expect(Option.map(app.maybeChat, (chat) => chat.agentId)).toEqual(Option.some(atlas.id));
      }),
    );
  });

  test("switching agents keeps the last chat on screen until the next one has something to show", () => {
    const scout = {
      id: AgentId.make("5c1a2b3d-0000-4000-8000-000000000002"),
      name: "Scout",
      handle: "scout",
      description: Option.none(),
    };

    const atlasChat = {
      agentId: atlas.id,
      page: ChatPage.Open({ conversation: emptyConversation }),
    };

    story(
      update,
      given({
        ...home(AgentList.Loaded({ agents: [atlas, scout] })),
        route: AppRoute.Agent({ locale: "en", agentId: atlas.id }),
        maybeChat: Option.some(atlasChat),
      }),
      message(Message.ChangedUrl({ url: urlOf(`/agents/${scout.id}`) })),
      model((app) => expect(app.maybeLeavingChat).toEqual(Option.some(atlasChat))),
      Command.resolve(LoadHistory, ChatMessage.SucceededLoadHistory({ messages: [] })),
      Command.resolve(ScrollToNewest, ChatMessage.CompletedScrollToNewest()),
      Command.resolve(WaitForLoadingGrace, ChatMessage.ElapsedLoadingGrace()),
      model((app) => {
        expect(app.maybeLeavingChat).toEqual(Option.none());
        expect(Option.map(app.maybeChat, (chat) => chat.agentId)).toEqual(Option.some(scout.id));
      }),
    );
  });

  test("a failed list can be loaded again", () => {
    story(
      update,
      given(home(AgentList.Failed({ problem: "Unavailable" }))),
      message(Message.ClickedRetryAgents()),
      model((app) => {
        expect(app.agentList).toEqual(AgentList.Loading());
      }),
      Command.resolve(LoadAgents, Message.FailedLoadAgents({ problem: "Unavailable" })),
    );
  });
});
