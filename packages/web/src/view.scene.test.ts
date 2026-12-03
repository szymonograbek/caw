import { AgentDescription } from "@gloaming/caw-plugin-sdk/agent";
import { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { Option } from "effect";
import { Dialog } from "@foldkit/ui";
import { click, Command, expect, given, Mount, role, scene, text } from "foldkit/scene";
import { fromString } from "foldkit/url";
import { describe, expect as expectValue, test } from "vitest";
import { LoadHistory, ScrollToNewest, WaitForLoadingGrace } from "./features/chat/command.ts";
import { Message as ChatMessage } from "./features/chat/message.ts";
import { Message } from "./message.ts";
import type { Model } from "./model.ts";
import { AgentList, MainAgent } from "./model.ts";
import { init, update } from "./update.ts";
import { view } from "./view.ts";

const caw = {
  id: AgentId.make("7d0c4b6e-1f2a-4c3d-8e9f-0a1b2c3d4e5f"),
  name: "Caw",
  handle: "caw",
  description: Option.none(),
};

const atlas = {
  id: AgentId.make("0b6f1d0e-6a4f-4c8e-9a51-6f0e2c1b7d3a"),
  name: "Atlas",
  handle: "atlas",
  description: Option.none(),
};

const longName =
  "An agent whose name keeps going far past what any crew bar could ever hold on one line";

const scout = {
  id: AgentId.make("5c1a2b3d-0000-4000-8000-000000000002"),
  name: longName,
  handle: "an-agent-whose-name-keeps-going",
  description: Option.none(),
};

const planner = {
  id: AgentId.make("5c1a2b3d-0000-4000-8000-000000000003"),
  name: "Planner",
  handle: "planner",
  description: Option.some(AgentDescription.make("Plans my week and keeps my notes in order")),
};

/** The app on `path` once Caw listed its Agents and named the Main Agent. */
const loadedOn = (path: string): Model => ({
  ...init(Option.getOrElse(fromString(`http://localhost${path}`), () => expectValue.fail(path)))
    .model,
  agentList: AgentList.Loaded({ agents: [caw, atlas, planner, scout] }),
  mainAgent: MainAgent.Loaded({ agent: caw }),
});

describe("the crew bar", () => {
  test("it links Home and Pages, marks where the person is, then shows the crew", () => {
    scene(
      { update, view },
      given(loadedOn("/pages")),
      expect(role("link", { name: "Home" })).toHaveAttr("href", "/"),
      expect(role("link", { name: "Caw" })).toHaveAttr("href", "/"),
      expect(role("link", { name: "Pages" })).toHaveAttr("aria-current", "page"),
      expect(role("button", { name: "Atlas" })).toHaveAttr("aria-pressed", "false"),
      expect(role("button", { name: longName })).toHaveAttr("title", longName),
      expect(role("button", { name: "New agent" })).toExist(),
    );
  });

  test("an Agent's description shows under its name in its crow's tooltip", () => {
    scene(
      { update, view },
      given(loadedOn("/pages")),
      expect(role("button", { name: "Planner" })).toHaveAttr(
        "title",
        "Planner\nPlans my week and keeps my notes in order",
      ),
      expect(role("button", { name: "Atlas" })).toHaveAttr("title", "Atlas"),
    );
  });

  test("a crow opens that Agent's chat beside the page, and closing it puts the page back alone", () => {
    scene(
      { update, view },
      given(loadedOn("/pages")),
      click(role("button", { name: "Atlas" })),
      Command.resolve(LoadHistory, ChatMessage.SucceededLoadHistory({ messages: [] })),
      Command.resolve(ScrollToNewest, ChatMessage.CompletedScrollToNewest()),
      Command.resolve(WaitForLoadingGrace, ChatMessage.ElapsedLoadingGrace()),
      expect(role("complementary", { name: "Chat with Atlas" })).toExist(),
      expect(role("button", { name: "Atlas" })).toHaveAttr("aria-pressed", "true"),
      expect(role("link", { name: "Open full chat" })).toHaveAttr("href", `/agents/${atlas.id}`),
      expect(role("heading", { name: "Pages" })).toExist(),
      click(role("button", { name: "Close chat" })),
      expect(role("complementary", { name: "Chat with Atlas" })).not.toExist(),
    );
  });

  test("the New agent dialog asks for an optional one-line description", () => {
    scene(
      { update, view },
      given(loadedOn("/pages")),
      click(role("button", { name: "New agent" })),
      Command.resolve(Dialog.ShowDialog, Dialog.Message.SucceededShowDialog()),
      Mount.resolve(Dialog.AcquireResources, Dialog.Message.SucceededAcquireResources()),
      expect(role("textbox", { name: "Description" })).toExist(),
      expect(text(/One line, up to 200 characters/)).toExist(),
    );
  });
});

describe("Home", () => {
  test("Home shows the Dashboard alone, with no chat beside it", () => {
    scene(
      { update, view },
      given(loadedOn("/")),
      expect(role("heading", { name: "Home", level: 1 })).toExist(),
      expect(role("complementary")).not.toExist(),
    );
  });

  test("the Main Agent's chat carries its name even when the Agent list predates it", () => {
    const home = init(
      Option.getOrElse(fromString(`http://localhost/agents/${caw.id}`), () =>
        expectValue.fail(caw.id),
      ),
    ).model;

    // `GET /main` creates the Main Agent, so a list loaded at the same time does not hold it.
    const listed = { ...home, agentList: AgentList.Loaded({ agents: [atlas] }) };
    const withMain = update(listed, Message.SucceededLoadMainAgent({ agent: caw })).model;

    const opened = update(
      withMain,
      Message.GotChatMessage({ message: ChatMessage.SucceededLoadHistory({ messages: [] }) }),
    ).model;

    scene(
      { update, view },
      given(opened),
      expect(role("heading", { name: "Hi, I'm Caw." })).toExist(),
    );
  });
});
