import { PageWork } from "@caw/plugin-web/page";
import { AgentDescription } from "@gloaming/caw-plugin-sdk/agent";
import { assert, describe, it } from "@effect/vitest";
import { Effect, Option } from "effect";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Menu, MenuEvents } from "effect/ui/kit";
import { Locator } from "effect/ui/testing";
import { ApiError } from "#domain/apiProblem";
import { agent, entry } from "../../../testing/fixtures.ts";
import { agentValue, newAgentValue } from "../domain/agentMenu.ts";
import { AgentMenuEvents, AgentMenuNoDeps } from "./AgentMenu.ts";

const caw = {
  ...agent("7d0c4b6e-1f2a-4c3d-8e9f-0a1b2c3d4e5f", "Caw"),
  description: Option.some(AgentDescription.make("Your main agent")),
};

const atlas = agent("0b6f1d0e-6a4f-4c8e-9a51-6f0e2c1b7d3a", "Atlas");

const planner = {
  ...agent("5c1a2b3d-0000-4000-8000-000000000003", "Planner"),
  description: Option.some(AgentDescription.make("Plans my week and keeps my notes in order")),
};

const longName = "An agent whose name keeps going far past what any top bar could hold";

const scout = agent("5c1a2b3d-0000-4000-8000-000000000002", longName);

const tracker = entry(
  "tracker",
  "Tracker",
  Option.none(),
  PageWork.cases.Working.make({ agentId: planner.id, agentName: planner.name }),
);

const gifts = entry(
  "gifts",
  "Gifts",
  Option.none(),
  PageWork.cases.Working.make({ agentId: scout.id, agentName: scout.name }),
);

const menuOf = (maybeOpenAgentId = Option.none<typeof atlas.id>()) =>
  HtmlScene.make(AgentMenuNoDeps, { locale: "en", maybeOpenAgentId });

const loadedMenu = (maybeOpenAgentId = Option.none<typeof atlas.id>()) =>
  menuOf(maybeOpenAgentId).pipe(
    Effect.map((s) =>
      s
        .loaded("agents", [atlas, caw, planner, scout])
        .loaded("mainAgent", caw)
        .loaded("pages", [tracker]),
    ),
  );

const opened = (maybeOpenAgentId = Option.none<typeof atlas.id>()) =>
  loadedMenu(maybeOpenAgentId).pipe(
    Effect.map((s) =>
      s.childEmit(Menu, MenuEvents.RequestedOpen({ reason: "trigger-press", triggerId: null })),
    ),
  );

const row = (name: string | RegExp) => HtmlLocator.role("menuitemradio", { name });

describe("the agent menu", () => {
  it.effect("its button names the Main Agent while no chat is open, and says it opens a menu", () =>
    Effect.gen(function* () {
      const s = yield* loadedMenu();

      s.expect(HtmlLocator.role("button", { name: "Chat with Caw" })).toHaveAttributes({
        "aria-haspopup": "menu",
        title: "Chat with Caw",
      });
    }),
  );

  it.effect("its button names the Agent whose chat is open, in full however long", () =>
    Effect.gen(function* () {
      const s = yield* loadedMenu(Option.some(scout.id));

      s.expect(HtmlLocator.role("button", { name: `Chat with ${longName}` })).toHaveAttribute(
        "title",
        `Chat with ${longName}`,
      );
    }),
  );

  it.effect("lists the Main Agent first, then the others in the order the API gave", () =>
    Effect.gen(function* () {
      const s = yield* opened();

      const names = s.all(HtmlLocator.role("menuitemradio")).map((node) => node.attrs?.["title"]);

      s.expect(HtmlLocator.role("menuitem", { name: "New agent" })).toExist();
      assert.deepStrictEqual(names, ["Caw", "Atlas", "Planner", longName]);
    }),
  );

  it.effect("each row says what the Agent is working on, else its description, else nothing", () =>
    Effect.gen(function* () {
      const s = yield* opened();

      s.expect(row(/^Planner/))
        .toHaveText("PlannerWorking on Tracker")
        .expect(row(/^Caw/))
        .toHaveText("CawYour main agent")
        .expect(row(/^Atlas/))
        .toHaveText("Atlas")
        .expect(Locator.text("No description"))
        .toBeAbsent();
    }),
  );

  it.effect("marks the Agent whose chat is open, and only that one", () =>
    Effect.gen(function* () {
      const s = yield* opened(Option.some(atlas.id));

      s.expect(row(/^Atlas/))
        .toHaveAttribute("aria-checked", "true")
        .expect(row(/^Caw/))
        .toHaveAttribute("aria-checked", "false");
    }),
  );

  it.effect("picking a row chooses that Agent, and New agent asks for the dialog", () =>
    Effect.gen(function* () {
      const s = yield* loadedMenu();

      s.childEmit(Menu, MenuEvents.RequestedOpen({ reason: "trigger-press", triggerId: null }))
        .childEmit(Menu, MenuEvents.Picked({ value: agentValue(planner.id) }))
        .emitted(AgentMenuEvents.ChoseAgent({ agentId: planner.id }))
        .childEmit(Menu, MenuEvents.Picked({ value: newAgentValue }))
        .emitted(AgentMenuEvents.ChoseNewAgent());
    }),
  );

  it.effect("beside the button, nothing links to a Page while no Agent is at work", () =>
    Effect.gen(function* () {
      const s = yield* loadedMenu();

      s.loaded("pages", [entry("gear", "Gear", Option.none())])
        .expect(HtmlLocator.role("link"))
        .toBeAbsent();
    }),
  );

  it.effect("beside the button, the one Agent at work says who it is and links to its Page", () =>
    Effect.gen(function* () {
      const s = yield* loadedMenu();

      s.expect(HtmlLocator.role("link", { name: "Planner is working on Tracker" }))
        .toHaveAttributes({ href: "/pages/tracker", title: "Planner is working on Tracker" })
        .expect(HtmlLocator.role("link", { name: "Planner is working on Tracker" }))
        .toHaveText("Planner is working on Tracker");
    }),
  );

  it.effect(
    "while the Main Agent reads a Page, the link and its row say reading, not working",
    () =>
      Effect.gen(function* () {
        const s = yield* loadedMenu();
        const inbox = entry("inbox", "Inbox", Option.none(), PageWork.cases.Reading.make({}));

        s.loaded("pages", [inbox])
          .expect(HtmlLocator.role("link", { name: "Caw is reading Inbox" }))
          .toHaveText("Caw is reading Inbox")
          .childEmit(Menu, MenuEvents.RequestedOpen({ reason: "trigger-press", triggerId: null }))
          .expect(row(/^Caw/))
          .toHaveText("CawReading Inbox");
      }),
  );

  it.effect(
    "once a second Agent starts, the link counts them and goes to the Pages list instead of switching Agent",
    () =>
      Effect.gen(function* () {
        const s = yield* loadedMenu();
        const both = `2 agents working: Planner is working on Tracker and ${longName} is working on Gifts`;

        s.loaded("pages", [tracker, gifts])
          .expect(HtmlLocator.role("link", { name: "Planner is working on Tracker" }))
          .toBeAbsent()
          .expect(HtmlLocator.role("link", { name: both }))
          .toHaveAttributes({ href: "/pages", title: both })
          .expect(HtmlLocator.role("link", { name: both }))
          .toHaveText("2 agents working2");
      }),
  );

  it.effect("shows nothing until Caw names the Main Agent", () =>
    Effect.gen(function* () {
      const s = yield* menuOf();

      s.keepPending("mainAgent")
        .loaded("agents", [caw, atlas])
        .loaded("pages", [])
        .expect(HtmlLocator.role("button"))
        .toBeAbsent();
    }),
  );

  it.effect("Agents that did not load say why, with a way to try again", () =>
    Effect.gen(function* () {
      const s = yield* menuOf();

      s.loadFailed("agents", new ApiError({ problem: "Unavailable", cause: undefined }))
        .loaded("mainAgent", caw)
        .loaded("pages", [])
        .click(
          HtmlLocator.role("button", {
            name: "Your agents did not load. Caw is not reachable. Check that the daemon is running. Try again",
          }),
        )
        .emitted(AgentMenuEvents.RequestedRetry())
        .expect(HtmlLocator.role("button", { name: "Chat with Caw" }))
        .toExist();
    }),
  );
});
