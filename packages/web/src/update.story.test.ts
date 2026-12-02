import { Dialog } from "@foldkit/ui";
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
import { CreateAgent } from "./features/new-agent/command.ts";
import { Message as NewAgentMessage } from "./features/new-agent/message.ts";
import * as NewAgent from "./features/new-agent/update.ts";
import { LoadAgents, PushUrl, ReplaceUrl } from "./command.ts";
import { Message } from "./message.ts";
import type { Model } from "./model.ts";
import { AgentList } from "./model.ts";
import { AppRoute } from "./route.ts";
import { update } from "./update.ts";

const atlas = { id: AgentId.make("0b6f1d0e-6a4f-4c8e-9a51-6f0e2c1b7d3a"), name: "Atlas" };

const home = (agentList: AgentList): Model => ({
  route: AppRoute.Home({ locale: "en" }),
  agentList,
  sidebar: "Collapsed",
  newAgent: NewAgent.init(),
  maybeChat: Option.none(),
  maybeLeavingChat: Option.none(),
});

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

const urlOf = (path: string) =>
  Option.getOrElse(fromString(`http://localhost${path}`), () => expect.fail(path));

describe("agents", () => {
  test("creating an agent through the dialog lists it and opens its chat", () => {
    story(
      update,
      given(home(AgentList.Loaded({ agents: [] }))),
      message(Message.ClickedNewAgent()),
      Command.resolve(Dialog.ShowDialog, Dialog.Message.SucceededShowDialog()),
      message(toNewAgent(NewAgentMessage.UpdatedName({ value: "  Atlas " }))),
      message(toNewAgent(NewAgentMessage.SubmittedForm())),
      Command.expectHas(CreateAgent({ agent: { name: "Atlas", purpose: Option.none() } })),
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

  test("home forwards to the first agent once the list loads", () => {
    story(
      update,
      given(home(AgentList.Loading())),
      message(Message.SucceededLoadAgents({ agents: [atlas] })),
      Command.expectExact(ReplaceUrl({ url: `/agents/${atlas.id}` })),
      Command.resolve(ReplaceUrl, Message.CompletedNavigate()),
    );
  });

  test("home stays put while there is no agent, so it can offer to create one", () => {
    story(
      update,
      given(home(AgentList.Loading())),
      message(Message.SucceededLoadAgents({ agents: [] })),
      Command.expectNone(),
    );
  });

  test("reaching an agent's path opens its chat and closes the sidebar", () => {
    story(
      update,
      given({ ...home(AgentList.Loaded({ agents: [atlas] })), sidebar: "Expanded" }),
      message(Message.ChangedUrl({ url: urlOf(`/agents/${atlas.id}`) })),
      Command.expectExact(LoadHistory({ agentId: atlas.id }), WaitForLoadingGrace()),
      Command.resolve(LoadHistory, ChatMessage.FailedLoadHistory({ problem: "NotFound" })),
      Command.resolve(WaitForLoadingGrace, ChatMessage.ElapsedLoadingGrace()),
      model((app) => {
        expect(app.sidebar).toBe("Collapsed");
        expect(Option.map(app.maybeChat, (chat) => chat.agentId)).toEqual(Option.some(atlas.id));
      }),
    );
  });

  test("switching agents keeps the last chat on screen until the next one has something to show", () => {
    const scout = { id: AgentId.make("5c1a2b3d-0000-4000-8000-000000000002"), name: "Scout" };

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
