import { AgentDescription } from "@gloaming/caw-plugin-sdk/agent";
import { assert, describe, it } from "@effect/vitest";
import { Effect, Option } from "effect";
import { Router } from "effect/ui";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { ApiError } from "#domain/apiProblem";
import { AppMessage, AppNoDeps } from "./App.ts";
import {
  NewAgentDialog,
  NewAgentDialogEvents,
} from "./features/agents/components/NewAgentDialog.ts";
import { Chat } from "./features/chat/components/Chat.ts";
import { ChatEvents } from "./features/chat/components/chatModel.ts";
import { HomePage, HomePageEvents } from "./pages/HomePage.ts";
import { AppRoute } from "./routes.ts";
import { agent } from "./testing/fixtures.ts";

const caw = agent("7d0c4b6e-1f2a-4c3d-8e9f-0a1b2c3d4e5f", "Caw");
const atlas = agent("0b6f1d0e-6a4f-4c8e-9a51-6f0e2c1b7d3a", "Atlas");

const longName =
  "An agent whose name keeps going far past what any crew bar could ever hold on one line";

const scout = agent("5c1a2b3d-0000-4000-8000-000000000002", longName);

const planner = {
  ...agent("5c1a2b3d-0000-4000-8000-000000000003", "Planner"),
  description: Option.some(AgentDescription.make("Plans my week and keeps my notes in order")),
};

const appOn = (route: AppRoute) => HtmlScene.make(AppNoDeps, { route, locale: "en" });

const loadedOn = (route: AppRoute) =>
  appOn(route).pipe(
    Effect.map((s) =>
      s.loaded("agents", [caw, atlas, planner, scout]).loaded("mainAgent", caw).loaded("pages", []),
    ),
  );

describe("the crew bar", () => {
  it.effect("it links Home and Pages, marks where the person is, then shows the crew", () =>
    Effect.gen(function* () {
      const s = yield* loadedOn(AppRoute.Pages());

      s.expect(HtmlLocator.role("link", { name: "Home" }))
        .toHaveAttribute("href", "/")
        .expect(HtmlLocator.role("link", { name: "Caw" }))
        .toHaveAttribute("href", "/")
        .expect(HtmlLocator.role("link", { name: "Pages" }))
        .toHaveAttribute("aria-current", "page")
        .expect(HtmlLocator.role("button", { name: "Atlas" }))
        .toHaveAttribute("aria-pressed", "false")
        .expect(HtmlLocator.role("button", { name: longName }))
        .toHaveAttribute("title", longName)
        .expect(HtmlLocator.role("button", { name: "New agent" }))
        .toExist();
    }),
  );

  it.effect("an Agent's description shows under its name in its crow's tooltip", () =>
    Effect.gen(function* () {
      const s = yield* loadedOn(AppRoute.Pages());

      s.expect(HtmlLocator.role("button", { name: "Planner" }))
        .toHaveAttribute("title", "Planner\nPlans my week and keeps my notes in order")
        .expect(HtmlLocator.role("button", { name: "Atlas" }))
        .toHaveAttribute("title", "Atlas");
    }),
  );

  it.effect("a crow opens that Agent's chat beside the page, and pressing it again closes it", () =>
    Effect.gen(function* () {
      const s = yield* loadedOn(AppRoute.Pages());

      s.click(HtmlLocator.role("button", { name: "Atlas" }))
        .expect(HtmlLocator.role("complementary", { name: "Chat with Atlas" }))
        .toExist()
        .expect(HtmlLocator.role("button", { name: "Atlas" }))
        .toHaveAttribute("aria-pressed", "true")
        .click(HtmlLocator.role("button", { name: "Atlas" }))
        .expect(HtmlLocator.role("complementary"))
        .toBeAbsent();
    }),
  );

  it.effect("the chat's own close button puts the page back alone", () =>
    Effect.gen(function* () {
      const s = yield* loadedOn(AppRoute.Pages());

      s.click(HtmlLocator.role("button", { name: "Atlas" }))
        .expect(HtmlLocator.role("complementary", { name: "Chat with Atlas" }))
        .toExist()
        .childEmit(Chat, `chat-${atlas.id}`, ChatEvents.RequestedClose())
        .expect(HtmlLocator.role("complementary"))
        .toBeAbsent()
        .expect(HtmlLocator.role("button", { name: "Atlas" }))
        .toHaveAttribute("aria-pressed", "false");
    }),
  );

  it.effect("the crew waits for Caw to name the Main Agent before it shows", () =>
    Effect.gen(function* () {
      const s = yield* appOn(AppRoute.Pages());

      s.keepPending("mainAgent")
        .loaded("agents", [caw, atlas])
        .loaded("pages", [])
        .expect(HtmlLocator.role("button", { name: "Atlas" }))
        .toBeAbsent()
        .expect(HtmlLocator.role("button", { name: "New agent" }))
        .toExist();
    }),
  );

  it.effect("Agents that did not load say why, with a way to try again", () =>
    Effect.gen(function* () {
      const s = yield* appOn(AppRoute.Pages());

      s.loadFailed("agents", new ApiError({ problem: "Unavailable", cause: undefined }))
        .loaded("mainAgent", caw)
        .loaded("pages", [])
        .expect(
          HtmlLocator.role("button", {
            name: "Your agents did not load. Caw is not reachable. Check that the daemon is running. Try again",
          }),
        )
        .toExist();
    }),
  );
});

describe("Home", () => {
  it.effect("Home shows the Dashboard alone, with no chat beside it", () =>
    Effect.gen(function* () {
      const s = yield* loadedOn(AppRoute.Home());

      s.expect(HtmlLocator.role("link", { name: "Home" }))
        .toHaveAttribute("aria-current", "page")
        .expect(HtmlLocator.role("complementary"))
        .toBeAbsent();
    }),
  );
});

describe("an Agent's page", () => {
  it.effect("the Main Agent's chat carries its name even when the Agent list predates it", () =>
    Effect.gen(function* () {
      const s = yield* appOn(AppRoute.Agent({ params: { agentId: caw.id } }));

      s.loaded("agents", [atlas]).loaded("mainAgent", caw).loaded("pages", []);

      const page = s.current.get(Locator.tag("main")).children?.[0];

      assert.strictEqual(page?.props?.["agentName"], "Caw");
    }),
  );

  it.effect("the Dashboard's suggestion reaches the Main Agent's composer", () =>
    Effect.gen(function* () {
      const s = yield* loadedOn(AppRoute.Home());

      s.childEmit(HomePage, "/", HomePageEvents.ChoseSuggestion({ text: "Build my dashboard" }))
        .expectExact(Router.Push)
        .resolve(Router.Push, "navigated")
        .subscription(
          "effect/ui/Router",
          AppMessage.ChangedRoute({ route: AppRoute.Agent({ params: { agentId: caw.id } }) }),
        );

      const page = s.current.get(Locator.tag("main")).children?.[0];

      assert.strictEqual(page?.props?.["initialDraft"], "Build my dashboard");
    }),
  );
});

describe("the New agent dialog", () => {
  it.effect("the crew bar's New agent opens it, and the Agent it creates opens", () =>
    Effect.gen(function* () {
      const s = yield* loadedOn(AppRoute.Pages());

      s.click(HtmlLocator.role("button", { name: "New agent" }))
        .childEmit(NewAgentDialog, "new-agent", NewAgentDialogEvents.CreatedAgent({ agent: atlas }))
        .expectExact(Router.Push)
        .resolve(Router.Push, "navigated");
    }),
  );
});
