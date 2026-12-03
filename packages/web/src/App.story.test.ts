import { WorkspaceEvent } from "@caw/plugin-web/page";
import { assert, describe, it } from "@effect/vitest";
import { Effect, Option } from "effect";
import { Component, Router } from "effect/ui";
import { Story } from "effect/ui/testing";
import { RefreshWorkspaceData, WorkspaceChange } from "#queries/workspaceChanges";
import {
  AppMessage,
  AppNoDeps,
  ChatSheetState,
  DialogState,
  ReloadAgents,
  WorkspaceFeedState,
} from "./App.ts";
import { AppRoute } from "./routes.ts";
import { agent, page, pageId } from "./testing/fixtures.ts";

const caw = agent("7d0c4b6e-1f2a-4c3d-8e9f-0a1b2c3d4e5f", "Caw");
const atlas = agent("0b6f1d0e-6a4f-4c8e-9a51-6f0e2c1b7d3a", "Atlas");

const appOn = (route: AppRoute) =>
  Story.make(AppNoDeps, { route, locale: "en" }).pipe(
    Effect.map((s) =>
      s.loaded("agents", [caw, atlas]).loaded("mainAgent", caw).loaded("pages", []),
    ),
  );

const onHome = () => appOn(AppRoute.Home());
const onPages = () => appOn(AppRoute.Pages());

const pushedRoute = (s: {
  readonly pending: ReadonlyArray<{ readonly command: { readonly args: unknown } }>;
}) => s.pending[0]?.command.args;

const received = (event: WorkspaceEvent) => AppMessage.ReceivedWorkspaceEvent({ event });

describe("the crew and the chat sheet", () => {
  it.effect("a crow opens its Agent's chat in the sheet, and pressing it again closes it", () =>
    Effect.gen(function* () {
      const s = yield* onPages();

      s.send(AppMessage.ClickedCrewMate({ agentId: atlas.id })).expectNone();
      assert.deepStrictEqual(s.model.chatSheet, ChatSheetState.Open({ agentId: atlas.id }));

      s.send(AppMessage.ClickedCrewMate({ agentId: atlas.id })).expectNone();
      assert.deepStrictEqual(s.model.chatSheet, ChatSheetState.Closed());
    }),
  );

  it.effect("the chat's own close button closes the sheet", () =>
    Effect.gen(function* () {
      const s = yield* onPages();

      s.send(AppMessage.ClickedCrewMate({ agentId: atlas.id }))
        .send(AppMessage.RequestedCloseChat())
        .expectNone();
      assert.deepStrictEqual(s.model.chatSheet, ChatSheetState.Closed());
    }),
  );

  it.effect("going Home closes the sheet: Home keeps the Dashboard to itself", () =>
    Effect.gen(function* () {
      const s = yield* onPages();

      s.send(AppMessage.ClickedCrewMate({ agentId: atlas.id }))
        .send(AppMessage.ChangedRoute({ route: AppRoute.Home() }))
        .expectNone();
      assert.deepStrictEqual(s.model.chatSheet, ChatSheetState.Closed());
    }),
  );

  it.effect("opening the full chat closes the sheet", () =>
    Effect.gen(function* () {
      const s = yield* onPages();

      s.send(AppMessage.ClickedCrewMate({ agentId: atlas.id }))
        .send(AppMessage.ChangedRoute({ route: AppRoute.Agent({ params: { agentId: atlas.id } }) }))
        .expectNone();
      assert.deepStrictEqual(s.model.chatSheet, ChatSheetState.Closed());
    }),
  );

  it.effect("a Page keeps the sheet open, so the chat stays beside it", () =>
    Effect.gen(function* () {
      const s = yield* onPages();

      s.send(AppMessage.ClickedCrewMate({ agentId: atlas.id }))
        .send(AppMessage.ChangedRoute({ route: AppRoute.Page({ params: { pageId } }) }))
        .expectNone();
      assert.deepStrictEqual(s.model.chatSheet, ChatSheetState.Open({ agentId: atlas.id }));
    }),
  );

  it.effect("on Home, a crow goes to that Agent's page instead of opening a sheet", () =>
    Effect.gen(function* () {
      const s = yield* onHome();

      s.send(AppMessage.ClickedCrewMate({ agentId: atlas.id })).expectExact(Router.Push);
      assert.deepStrictEqual(pushedRoute(s), {
        route: AppRoute.Agent({ params: { agentId: atlas.id } }),
      });
      s.resolve(Router.Push, "navigated");
      assert.deepStrictEqual(s.model.chatSheet, ChatSheetState.Closed());
    }),
  );

  it.effect("on an Agent's own page, a crow goes to that Agent's page instead", () =>
    Effect.gen(function* () {
      const s = yield* appOn(AppRoute.Agent({ params: { agentId: caw.id } }));

      s.send(AppMessage.ClickedCrewMate({ agentId: atlas.id })).expectExact(Router.Push);
      assert.deepStrictEqual(pushedRoute(s), {
        route: AppRoute.Agent({ params: { agentId: atlas.id } }),
      });
      s.resolve(Router.Push, "navigated");
    }),
  );

  it.effect(
    "the empty Dashboard's suggestion goes to the Main Agent's page with it in the composer",
    () =>
      Effect.gen(function* () {
        const s = yield* onHome();
        const suggestion = Option.some({ agentId: caw.id, text: "Build my dashboard" });

        s.send(AppMessage.ChoseSuggestion({ text: "Build my dashboard" })).expectExact(Router.Push);
        assert.deepStrictEqual(pushedRoute(s), {
          route: AppRoute.Agent({ params: { agentId: caw.id } }),
        });
        s.resolve(Router.Push, "navigated").send(
          AppMessage.ChangedRoute({ route: AppRoute.Agent({ params: { agentId: caw.id } }) }),
        );
        assert.deepStrictEqual(s.model.maybeSuggestion, suggestion);

        s.send(AppMessage.ChangedRoute({ route: AppRoute.Pages() }));
        assert.deepStrictEqual(s.model.maybeSuggestion, Option.none());
      }),
  );
});

describe("the crew's Agents", () => {
  it.effect("a failed list can be loaded again, with the Main Agent", () =>
    Effect.gen(function* () {
      const s = yield* onHome();

      s.send(AppMessage.ClickedRetryAgents())
        .expectExact(ReloadAgents)
        .resolve(ReloadAgents, Component.noop);
    }),
  );
});

describe("the workspace's live stream", () => {
  it.effect("each announced change reads again what it made stale", () =>
    Effect.gen(function* () {
      const s = yield* onHome();
      const event = WorkspaceEvent.cases.ChangedAgents.make({});

      s.send(received(event)).expectExact(
        RefreshWorkspaceData.make({ change: WorkspaceChange.Announced({ event }) }),
      );
      s.resolve(RefreshWorkspaceData, Component.noop);
    }),
  );

  it.effect("a connection that comes back after it was lost reads everything again", () =>
    Effect.gen(function* () {
      const s = yield* onHome();

      s.send(AppMessage.ConnectedWorkspaceFeed())
        .send(AppMessage.LostWorkspaceFeed())
        .send(AppMessage.ConnectedWorkspaceFeed())
        .expectExact(RefreshWorkspaceData.make({ change: WorkspaceChange.Reconnected() }))
        .resolve(RefreshWorkspaceData, Component.noop);
      assert.deepStrictEqual(s.model.workspaceFeed, WorkspaceFeedState.Live());
    }),
  );

  it.effect(
    "the first connection reads nothing again, since the first loads are still in flight",
    () =>
      Effect.gen(function* () {
        const s = yield* onHome();

        s.send(AppMessage.ConnectedWorkspaceFeed()).expectNone();
        assert.deepStrictEqual(s.model.workspaceFeed, WorkspaceFeedState.Live());
      }),
  );
});

describe("the New agent and New page dialogs", () => {
  it.effect("an Agent created in its dialog closes the dialog and opens the Agent's page", () =>
    Effect.gen(function* () {
      const s = yield* onPages();

      s.send(AppMessage.ClickedNewAgent()).expectNone();
      assert.deepStrictEqual(s.model.dialog, DialogState.NewAgent());

      s.send(AppMessage.CreatedAgent({ agent: atlas })).expectExact(Router.Push);
      assert.deepStrictEqual(pushedRoute(s), {
        route: AppRoute.Agent({ params: { agentId: atlas.id } }),
      });
      s.resolve(Router.Push, "navigated");
      assert.deepStrictEqual(s.model.dialog, DialogState.Closed());
    }),
  );

  it.effect("New page opens a top-level Page's dialog, and a close request closes it", () =>
    Effect.gen(function* () {
      const s = yield* onPages();

      s.send(AppMessage.RequestedNewPage()).expectNone();
      assert.deepStrictEqual(s.model.dialog, DialogState.NewPage({ maybeParentId: Option.none() }));

      s.send(AppMessage.RequestedCloseDialog()).expectNone();
      assert.deepStrictEqual(s.model.dialog, DialogState.Closed());
    }),
  );

  it.effect("a subpage opens the dialog inside its parent, and the created Page opens", () =>
    Effect.gen(function* () {
      const s = yield* appOn(AppRoute.Page({ params: { pageId } }));

      s.send(AppMessage.RequestedSubpage({ parentId: pageId })).expectNone();
      assert.deepStrictEqual(
        s.model.dialog,
        DialogState.NewPage({ maybeParentId: Option.some(pageId) }),
      );

      s.send(AppMessage.CreatedPage({ page: page("") })).expectExact(Router.Push);
      assert.deepStrictEqual(pushedRoute(s), { route: AppRoute.Page({ params: { pageId } }) });
      s.resolve(Router.Push, "navigated");
      assert.deepStrictEqual(s.model.dialog, DialogState.Closed());
    }),
  );
});
