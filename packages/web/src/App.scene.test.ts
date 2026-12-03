import { AgentDescription } from "@gloaming/caw-plugin-sdk/agent";
import { assert, describe, it } from "@effect/vitest";
import { Effect, Option, Predicate } from "effect";
import { Component, Router } from "effect/ui";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { AppNoDeps } from "./App.ts";
import { ReloadAgents, ShowCreatedPage, StartDraft } from "./appCommands.ts";
import { AppMessage } from "./appModel.ts";
import { AgentMenu, AgentMenuEvents } from "./features/agents/components/AgentMenu.ts";
import {
  NewAgentDialog,
  NewAgentDialogEvents,
} from "./features/agents/components/NewAgentDialog.ts";
import { Chat } from "./features/chat/components/Chat.ts";
import { ChatEvents } from "./features/chat/components/chatModel.ts";
import { HomePage, HomePageEvents } from "./pages/HomePage.ts";
import { PagePage, PagePageEvents } from "./pages/pages/PagePage.ts";
import { AppRoute } from "./routes.ts";
import { OpenedPage } from "./features/pages/domain/editorPage.ts";
import { agent, draftKey, pageId } from "./testing/fixtures.ts";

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

describe("the top bar", () => {
  it.effect("it links Home and Pages, marks where the person is, and holds the agent menu", () =>
    Effect.gen(function* () {
      const s = yield* loadedOn(AppRoute.Pages());

      s.expect(HtmlLocator.role("link", { name: "Home" }))
        .toHaveAttribute("href", "/")
        .expect(HtmlLocator.role("link", { name: "Caw" }))
        .toHaveAttribute("href", "/")
        .expect(HtmlLocator.role("link", { name: "Pages" }))
        .toHaveAttribute("aria-current", "page")
        .childEmit(AgentMenu, "agent-menu", AgentMenuEvents.ChoseAgent({ agentId: atlas.id }))
        .expect(HtmlLocator.role("complementary", { name: "Chat with Atlas" }))
        .toExist();
    }),
  );

  it.effect(
    "choosing an Agent opens its chat beside the page, and choosing it again closes it",
    () =>
      Effect.gen(function* () {
        const s = yield* loadedOn(AppRoute.Pages());

        s.childEmit(AgentMenu, "agent-menu", AgentMenuEvents.ChoseAgent({ agentId: atlas.id }))
          .expect(HtmlLocator.role("complementary", { name: "Chat with Atlas" }))
          .toExist()
          .childEmit(AgentMenu, "agent-menu", AgentMenuEvents.ChoseAgent({ agentId: atlas.id }))
          .expect(HtmlLocator.role("complementary"))
          .toBeAbsent();
      }),
  );

  it.effect("the chat's own close button puts the page back alone", () =>
    Effect.gen(function* () {
      const s = yield* loadedOn(AppRoute.Pages());

      s.childEmit(AgentMenu, "agent-menu", AgentMenuEvents.ChoseAgent({ agentId: atlas.id }))
        .expect(HtmlLocator.role("complementary", { name: "Chat with Atlas" }))
        .toExist()
        .childEmit(Chat, "chat", ChatEvents.RequestedClose())
        .expect(HtmlLocator.role("complementary"))
        .toBeAbsent();
    }),
  );

  it.effect("the menu's retry reloads the Agents", () =>
    Effect.gen(function* () {
      const s = yield* loadedOn(AppRoute.Pages());

      s.childEmit(AgentMenu, "agent-menu", AgentMenuEvents.RequestedRetry())
        .expectExact(ReloadAgents)
        .resolve(ReloadAgents, Component.noop);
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
  it.effect("the agent menu's New agent opens it, and the Agent it creates opens", () =>
    Effect.gen(function* () {
      const s = yield* loadedOn(AppRoute.Pages());

      s.childEmit(AgentMenu, "agent-menu", AgentMenuEvents.ChoseNewAgent())
        .childEmit(NewAgentDialog, "new-agent", NewAgentDialogEvents.CreatedAgent({ agent: atlas }))
        .expectExact(Router.Push)
        .resolve(Router.Push, "navigated");
    }),
  );
});

/** The key the page in the main area is mounted under: a new key mounts a fresh page. */
const mainPageKey = (s: { readonly current: HtmlScene.Steps<typeof AppNoDeps>["current"] }) => {
  const page = s.current.get(Locator.tag("main")).children?.[0];

  return Predicate.hasProperty(page, "key") ? page.key : undefined;
};

const draftRoute = AppRoute.NewPage({ search: { draft: draftKey } });
const draftPath = AppRoute.print(draftRoute);

/** What the page in the main area opens, as its props say. */
const mainOpened = (s: { readonly current: HtmlScene.Steps<typeof AppNoDeps>["current"] }) => {
  const page = s.current.get(Locator.tag("main")).children?.[0];

  return Predicate.hasProperty(page, "props") && Predicate.hasProperty(page.props, "opened")
    ? page.props.opened
    : undefined;
};

describe("a new Page's draft", () => {
  it.effect("a link to a new Page gets the draft's key into its address before it opens", () =>
    Effect.gen(function* () {
      const s = yield* loadedOn(AppRoute.NewPage({ search: { parent: pageId } }));

      assert.strictEqual(mainPageKey(s), undefined);

      s.expectExact(StartDraft)
        .resolve(StartDraft, draftKey)
        .expectExact(Router.PatchSearch)
        .check((current) =>
          assert.deepStrictEqual(current.pending[0]?.command.args, {
            route: AppRoute.NewPage({ search: { parent: pageId } }),
            patch: { draft: draftKey },
            history: "replace",
            scroll: false,
          }),
        )
        .resolve(Router.PatchSearch, "navigated")
        .subscription(
          "effect/ui/Router",
          AppMessage.ChangedRoute({
            route: AppRoute.NewPage({ search: { parent: pageId, draft: draftKey } }),
          }),
        );

      // Nothing can hold a key made up just now, so the draft opens at once.
      assert.deepStrictEqual(
        mainOpened(s),
        OpenedPage.New({ draftKey, maybeParentId: Option.some(pageId) }),
      );
    }),
  );

  it.effect("a draft's address opened again asks whether it became a Page", () =>
    Effect.gen(function* () {
      const s = yield* loadedOn(draftRoute);

      s.expectNone();
      assert.deepStrictEqual(
        mainOpened(s),
        OpenedPage.Reopened({ draftKey, maybeParentId: Option.none() }),
      );
    }),
  );

  it.effect(
    "once created, the address becomes the Page's in place, and the same editor stays open",
    () =>
      Effect.gen(function* () {
        const s = yield* loadedOn(draftRoute);
        const mountKey = mainPageKey(s);

        s.childEmit(
          PagePage,
          draftPath,
          PagePageEvents.CreatedPage({ pageId, maybeLeaving: Option.none() }),
        )
          .expectExact(ShowCreatedPage)
          .check((current) =>
            assert.deepStrictEqual(current.pending[0]?.command.args, {
              pageId,
              maybeLeaving: Option.none(),
            }),
          )
          .resolve(ShowCreatedPage, Component.noop)
          .subscription(
            "effect/ui/Router",
            AppMessage.ChangedRoute({ route: AppRoute.Page({ params: { pageId } }) }),
          );

        assert.strictEqual(mountKey, draftPath);
        assert.strictEqual(mainPageKey(s), mountKey);
      }),
  );

  it.effect("the Page opened again later is a fresh one", () =>
    Effect.gen(function* () {
      const s = yield* loadedOn(draftRoute);

      s.childEmit(
        PagePage,
        draftPath,
        PagePageEvents.CreatedPage({ pageId, maybeLeaving: Option.none() }),
      )
        .resolve(ShowCreatedPage, Component.noop)
        .subscription(
          "effect/ui/Router",
          AppMessage.ChangedRoute({ route: AppRoute.Page({ params: { pageId } }) }),
        )
        .subscription("effect/ui/Router", AppMessage.ChangedRoute({ route: AppRoute.Pages() }))
        .subscription(
          "effect/ui/Router",
          AppMessage.ChangedRoute({ route: AppRoute.Page({ params: { pageId } }) }),
        );

      assert.strictEqual(mainPageKey(s), `/pages/${pageId}`);
    }),
  );

  it.effect("a draft created as the person left hands that leaving on with the Page", () =>
    Effect.gen(function* () {
      const s = yield* loadedOn(draftRoute);
      const back = Router.Attempt.members[2].make({ index: 0 });

      s.childEmit(
        PagePage,
        draftPath,
        PagePageEvents.CreatedPage({ pageId, maybeLeaving: Option.some(back) }),
      )
        .expectExact(ShowCreatedPage)
        .check((current) =>
          assert.deepStrictEqual(current.pending[0]?.command.args, {
            pageId,
            maybeLeaving: Option.some(back),
          }),
        )
        .resolve(ShowCreatedPage, Component.noop);
    }),
  );
});
