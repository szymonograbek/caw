import type { Block } from "@caw/plugin-web/dashboard-node";
import {
  DashboardView,
  List,
  Metric,
  PageLink,
  Progress,
  Row,
  Section,
  Text,
} from "@caw/plugin-web/dashboard-node";
import { PageId } from "@caw/plugin-web/page";
import { describe, it } from "@effect/vitest";
import { Effect, Option } from "effect";
import { Component } from "effect/ui";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { ApiError } from "#domain/apiProblem";
import { HomePageEvents, HomePageNoDeps, ReloadDashboard } from "./HomePage.ts";

const blocks: ReadonlyArray<Block> = [
  Section.make({
    title: "Homelab build",
    children: [
      Row.make({
        children: [
          Metric.make({ label: "Budget", value: "2000 PLN", hint: Option.some("GPU and PSU") }),
          Metric.make({ label: "Parts chosen", value: "3 of 7", hint: Option.none() }),
        ],
      }),
      Progress.make({ label: "Research", percent: 40 }),
    ],
  }),
  Text.make({ markdown: "Next: **pick a case**." }),
  List.make({ title: "To buy", items: ["Fans", "Fans"] }),
  PageLink.make({ pageId: PageId.make("homelab-pc-research"), label: "Homelab PC research" }),
];

const home = () => HtmlScene.make(HomePageNoDeps, { locale: "en", mainAgentName: "Caw" });

const ready = (problems: ReadonlyArray<string>) =>
  DashboardView.cases.Ready.make({ dashboard: { title: "My week", children: blocks }, problems });

describe("Home's Dashboard", () => {
  it.effect("every kind of block renders with its content, under the Dashboard's title", () =>
    Effect.gen(function* () {
      const s = yield* home();

      s.loaded("dashboard", ready([]))
        .expect(HtmlLocator.role("heading", { name: "My week", level: 1 }))
        .toExist()
        .expect(HtmlLocator.role("heading", { name: "Homelab build" }))
        .toExist()
        .expect(Locator.text("2000 PLN"))
        .toExist()
        .expect(Locator.text("GPU and PSU"))
        .toExist()
        .expect(Locator.text("3 of 7"))
        .toExist()
        .expect(HtmlLocator.role("progressbar", { name: "Research" }))
        .toHaveAttribute("aria-valuenow", "40")
        .expect(HtmlLocator.role("strong"))
        .toHaveText("pick a case")
        .expect(HtmlLocator.role("heading", { name: "To buy" }))
        .toExist()
        .expect(HtmlLocator.role("link", { name: "Homelab PC research" }))
        .toHaveAttribute("href", "/pages/homelab-pc-research")
        .expect(Locator.text("did not show"))
        .toBeAbsent();
    }),
  );

  it.effect("parts the parser dropped are mentioned quietly, under what did show", () =>
    Effect.gen(function* () {
      const s = yield* home();

      s.loaded("dashboard", ready(["Unknown component Chart"]))
        .expect(Locator.text("1 part did not show"))
        .toExist()
        .expect(Locator.text("Unknown component Chart"))
        .toExist()
        .expect(Locator.text("2000 PLN"))
        .toExist();
    }),
  );

  it.effect("before the Main Agent wrote one, it offers a request to send", () =>
    Effect.gen(function* () {
      const s = yield* home();

      s.loaded("dashboard", DashboardView.cases.Empty.make({}))
        .expect(HtmlLocator.role("heading", { name: "Home", level: 1 }))
        .toExist()
        .expect(HtmlLocator.role("heading", { name: "Ask Caw to build your dashboard" }))
        .toExist()
        .click(HtmlLocator.role("button", { name: "Ask Caw" }))
        .emitted(
          HomePageEvents.ChoseSuggestion({
            text: "Build my dashboard: what my agents are working on, and the pages I am writing.",
          }),
        );
    }),
  );

  it.effect("a Dashboard that did not parse says so and what went wrong", () =>
    Effect.gen(function* () {
      const s = yield* home();

      s.loaded(
        "dashboard",
        DashboardView.cases.Invalid.make({ problems: ["Line 1: expected a component"] }),
      )
        .expect(HtmlLocator.role("heading", { name: "The dashboard did not come out right" }))
        .toExist()
        .expect(Locator.text("Line 1: expected a component"))
        .toExist();
    }),
  );

  it.effect("while it loads, a placeholder of its shape holds the space", () =>
    Effect.gen(function* () {
      const s = yield* home();

      s.keepPending("dashboard")
        .expect(HtmlLocator.role("status", { name: "Loading the dashboard" }))
        .toExist();
    }),
  );

  it.effect("a Dashboard that did not load says why, and can be tried again", () =>
    Effect.gen(function* () {
      const s = yield* home();

      s.loadFailed("dashboard", new ApiError({ problem: "Unavailable", cause: undefined }))
        .expect(HtmlLocator.role("heading", { name: "The dashboard did not load" }))
        .toExist()
        .click(HtmlLocator.role("button", { name: "Try again" }))
        .expectExact(ReloadDashboard)
        .resolve(ReloadDashboard, Component.noop);
    }),
  );

  it.effect("a reload that fails keeps the Dashboard on screen", () =>
    Effect.gen(function* () {
      const s = yield* home();

      s.loaded("dashboard", ready([]))
        .loadFailed("dashboard", new ApiError({ problem: "Unavailable", cause: undefined }))
        .expect(Locator.text("2000 PLN"))
        .toExist()
        .expect(HtmlLocator.role("heading", { name: "The dashboard did not load" }))
        .toBeAbsent();
    }),
  );
});
