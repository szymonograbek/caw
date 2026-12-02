import { PageId, PageWork } from "@caw/plugin-web/page";
import {
  click,
  expect,
  expectOutMessage,
  given,
  label,
  placeholder,
  role,
  scene,
  text,
  type,
  withViewInputs,
} from "foldkit/scene";
import { describe, test } from "vitest";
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
  listedTitle: "Homelab PC research",
  ancestors: [],
  subpages: [],
  workGround: "Crimson" as const,
};

const editorView = withViewInputs(view, inputs);

const withWork = (editor: Model, work: PageWork): Model =>
  PageState.match(editor.state, {
    Loading: () => editor,
    Failed: () => editor,
    Open: ({ document }) => ({
      ...editor,
      state: PageState.Open({ document: { ...document, work } }),
    }),
  });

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
      expect(label("Page content")).toHaveAttr("placeholder", emptyHint),
      expect(text("Saved")).toExist(),
      click(role("button", { name: "Preview" })),
      expect(role("button", { name: "Preview" })).toHaveAttr("aria-pressed", "true"),
      expect(text(emptyHint)).toExist(),
    );
  });

  test("typing marks the text unsaved", () => {
    scene(
      { update, view: editorView() },
      given(syncedPage("")),
      type(label("Page content"), "Find a GPU."),
      expect(label("Page content")).toHaveValue("Find a GPU."),
      expect(text("Unsaved changes")).toExist(),
    );
  });

  test("the preview renders the Markdown", () => {
    scene(
      { update, view: editorView() },
      given(syncedPage("## Candidates\n\n- RTX 4060")),
      click(role("button", { name: "Preview" })),
      expect(role("heading", { name: "Candidates" })).toExist(),
      expect(role("listitem")).toHaveText("RTX 4060"),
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
      expect(label("Page content")).not.toExist(),
      expect(placeholder(emptyHint)).not.toExist(),
    );
  });
});
