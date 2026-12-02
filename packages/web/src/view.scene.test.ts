import { AgentDescription } from "@gloaming/caw-plugin-sdk/agent";
import { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { Option } from "effect";
import { Dialog } from "@foldkit/ui";
import { click, Command, expect, given, Mount, role, scene, text } from "foldkit/scene";
import { fromString } from "foldkit/url";
import { describe, expect as expectValue, test } from "vitest";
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
  "An agent whose name keeps going far past what any sidebar could ever hold on one line";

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

describe("the sidebar", () => {
  test("it links Home and Pages, then the other Agents, and marks where the person is", () => {
    scene(
      { update, view },
      given(loadedOn("/pages")),
      expect(role("link", { name: "Home" })).toHaveAttr("href", "/"),
      expect(role("link", { name: "Pages" })).toHaveAttr("aria-current", "page"),
      expect(role("link", { name: "Atlas" })).toHaveAttr("href", `/agents/${atlas.id}`),
      expect(role("link", { name: longName })).toHaveAttr("href", `/agents/${scout.id}`),
      expect(role("link", { name: "Caw" })).toHaveAttr("href", "/"),
      expect(role("button", { name: "New agent" })).toExist(),
    );
  });

  test("as a rail, every item keeps its name and the current one stays marked", () => {
    scene(
      { update, view },
      given(loadedOn(`/agents/${atlas.id}`)),
      click(role("button", { name: "Collapse sidebar" })),
      expect(role("button", { name: "Expand sidebar" })).toExist(),
      expect(role("link", { name: "Home" })).toHaveAttr("title", "Home"),
      expect(role("link", { name: "Pages" })).toHaveAttr("title", "Pages"),
      expect(role("link", { name: "Atlas" })).toHaveAttr("aria-current", "page"),
      expect(role("link", { name: longName })).toHaveAttr("title", longName),
      expect(role("button", { name: "New agent" })).toHaveAttr("title", "New agent"),
      click(role("button", { name: "Expand sidebar" })),
      expect(role("button", { name: "Collapse sidebar" })).toExist(),
    );
  });

  test("an Agent's description shows under its name in the link's tooltip, in both layouts", () => {
    const tooltip = "Planner\nPlans my week and keeps my notes in order";

    scene(
      { update, view },
      given(loadedOn("/pages")),
      expect(role("link", { name: "Planner" })).toHaveAttr("title", tooltip),
      expect(role("link", { name: "Atlas" })).toHaveAttr("title", "Atlas"),
      click(role("button", { name: "Collapse sidebar" })),
      expect(role("link", { name: "Planner" })).toHaveAttr("title", tooltip),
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
  test("the Main Agent's chat carries its name even when the Agent list predates it", () => {
    const home = init(
      Option.getOrElse(fromString("http://localhost/"), () => expectValue.fail("/")),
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
