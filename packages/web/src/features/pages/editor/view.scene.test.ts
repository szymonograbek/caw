import { PageId, PageWork } from "@caw/plugin-web/page";
import type { PresentAgent } from "@caw/plugin-web/page";
import { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import {
  click,
  CustomElement,
  expect,
  within,
  expectOutMessage,
  given,
  role,
  scene,
  selector,
  text,
  withViewInputs,
} from "foldkit/scene";
import { describe, test } from "vitest";
import { pageEditorElement } from "../../../ui/page-editor/page-editor.ts";
import { openPage, pageId, shopping, syncedPage } from "../page-fixture.ts";
import { OutMessage } from "./message.ts";
import type { Model } from "./model.ts";
import { Draft, PageState } from "./model.ts";
import { init, update } from "./update.ts";
import { view } from "./view.ts";

const idle = PageWork.cases.Idle.make({});

const parentLink = { id: PageId.make("homelab"), title: "Homelab", work: idle };

const subpageLink = {
  id: PageId.make("gpu"),
  title: "GPU",
  work: PageWork.cases.Working.make({ agentId: shopping.id, agentName: shopping.name }),
};

const inputs = {
  locale: "en" as const,
  mainAgentName: "Caw",
  agents: [],
  grounds: [],
  listedTitle: "Homelab PC research",
  ancestors: [],
  subpages: [],
  workGround: "Crimson" as const,
};

const editorView = withViewInputs(view, inputs);

const editorElement = selector(pageEditorElement.tag);

const withWork = (editor: Model, work: PageWork): Model =>
  PageState.match(editor.state, {
    Loading: () => editor,
    Failed: () => editor,
    Open: ({ document }) => ({
      ...editor,
      state: PageState.Open({ document: { ...document, work } }),
    }),
  });

const withPresent = (editor: Model, present: ReadonlyArray<PresentAgent>): Model =>
  PageState.match(editor.state, {
    Loading: () => editor,
    Failed: () => editor,
    Open: ({ document }) => ({
      ...editor,
      state: PageState.Open({ document: { ...document, present } }),
    }),
  });

const presentAgent = (index: number, name = `Agent ${index}`): PresentAgent => ({
  agentId: AgentId.make(`agent-${index}`),
  agentName: name,
});

const onThisPage = role("group", { name: "Agents on this page" });

const emptyHint =
  "Write what you need. Mention an agent with @name, or leave it and Caw will find one.";

describe("a Page", () => {
  test("while it loads, it shows the listed title and a placeholder at the final size", () => {
    scene(
      { update, view: editorView() },
      given(init(pageId).model),
      expect(role("heading", { name: "Homelab PC research" })).toExist(),
      expect(role("status", { name: "Loading the page" })).toExist(),
    );
  });

  test("an empty Page invites the person to write, and says who will pick it up", () => {
    scene(
      { update, view: editorView() },
      given(syncedPage("")),
      expect(editorElement).toHaveAttr("placeholder", emptyHint),
      expect(editorElement).toHaveAttr("label", "Page content"),
      expect(text("Saved")).toExist(),
    );
  });

  test("the editor shows the Page's Markdown as Caw has it", () => {
    scene(
      { update, view: editorView() },
      given(syncedPage("## Candidates\n\n- RTX 4060\n")),
      expect(editorElement).toHaveAttr("markdown", "## Candidates\n\n- RTX 4060\n"),
    );
  });

  test("an edit in the editor marks the text unsaved and stays on screen", () => {
    scene(
      { update, view: editorView() },
      given(syncedPage("")),
      CustomElement.emit(pageEditorElement, editorElement, "changed-markdown", {
        markdown: "Find a GPU.\n",
      }),
      expect(text("Unsaved changes")).toExist(),
      expect(editorElement).toHaveAttr("markdown", "Find a GPU.\n"),
    );
  });

  test("a save that failed says so, and offers to save again", () => {
    scene(
      { update, view: editorView() },
      given(openPage(Draft.SaveFailed({ base: "", draft: "Find a GPU.", problem: "Unavailable" }))),
      expect(text("Not saved")).toExist(),
      expect(role("button", { name: "Save again" })).toExist(),
    );
  });

  test("an Agent working on the Page shows above the text", () => {
    scene(
      { update, view: editorView() },
      given(
        withWork(
          syncedPage("Find a GPU."),
          PageWork.cases.Working.make({ agentId: shopping.id, agentName: shopping.name }),
        ),
      ),
      expect(text("Shopping is working")).toExist(),
    );
  });

  test("the path above links each parent, and each subpage is listed with its work", () => {
    scene(
      { update, view: editorView({ ...inputs, ancestors: [parentLink], subpages: [subpageLink] }) },
      given(syncedPage("Find a GPU.")),
      expect(role("navigation", { name: "Where this page sits" })).toExist(),
      expect(role("link", { name: "Homelab" })).toHaveAttr("href", "/pages/homelab"),
      expect(role("link", { name: /GPU/ })).toHaveAttr("href", "/pages/gpu"),
      expect(text("Shopping is working")).toExist(),
      click(role("button", { name: "Add subpage" })),
      expectOutMessage(OutMessage.RequestedSubpage({ parentId: pageId })),
    );
  });

  test("a Page that does not exist says so, with no editor", () => {
    scene(
      { update, view: editorView() },
      given({ pageId, state: PageState.Failed({ problem: "NotFound" }) }),
      expect(role("heading", { name: "This page did not open" })).toExist(),
      expect(editorElement).not.toExist(),
    );
  });
});

describe("Agents on a Page", () => {
  test("each Agent looking at the Page shows at the top, named for people who cannot see it", () => {
    const longName = `Homelab Researcher ${"and Power Budget Analyst ".repeat(8)}`.trim();

    scene(
      { update, view: editorView() },
      given(
        withPresent(syncedPage("Find a GPU."), [
          presentAgent(1, "🐦🐦🐦"),
          presentAgent(2, longName),
        ]),
      ),
      expect(within(onThisPage, role("img", { name: "🐦🐦🐦 is on this page" }))).toExist(),
      expect(within(onThisPage, role("img", { name: `${longName} is on this page` }))).toExist(),
    );
  });

  test("past four Agents, the last place counts the rest", () => {
    const present = [1, 2, 3, 4, 5, 6].map((index) => presentAgent(index));

    scene(
      { update, view: editorView() },
      given(withPresent(syncedPage("Find a GPU."), present)),
      expect(role("img", { name: "Agent 3 is on this page" })).toExist(),
      expect(role("img", { name: "Agent 4 is on this page" })).toBeAbsent(),
      expect(role("img", { name: "3 more agents are on this page" })).toHaveText("+3"),
    );
  });

  test("four Agents all show, with no count", () => {
    const present = [1, 2, 3, 4].map((index) => presentAgent(index));

    scene(
      { update, view: editorView() },
      given(withPresent(syncedPage("Find a GPU."), present)),
      expect(role("img", { name: "Agent 4 is on this page" })).toExist(),
      expect(text("+1")).toBeAbsent(),
    );
  });

  test("the place for Agents is there before any arrive, and while the Page loads", () => {
    scene({ update, view: editorView() }, given(init(pageId).model), expect(onThisPage).toExist());
    scene(
      { update, view: editorView() },
      given(syncedPage("Find a GPU.")),
      expect(onThisPage).toBeEmpty(),
    );
  });
});
