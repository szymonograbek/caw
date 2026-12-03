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
import { Option } from "effect";
import {
  click,
  expect,
  expectOutMessage,
  given,
  role,
  scene,
  text,
  withViewInputs,
} from "foldkit/scene";
import { describe, test } from "vitest";
import { Refresh } from "../../shared/refresh.ts";
import { OutMessage } from "./message.ts";
import type { Model } from "./model.ts";
import { Board } from "./model.ts";
import { update } from "./update.ts";
import { view } from "./view.ts";

const dashboardView = withViewInputs(view, { locale: "en", mainAgentName: "Caw" });

const showing = (board: Board): Model => ({ board, refresh: Refresh.Idle() });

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

describe("dashboard view", () => {
  test("every kind of block renders with its content", () => {
    scene(
      { update, view: dashboardView() },
      given(
        showing(
          Board.Loaded({
            view: DashboardView.cases.Ready.make({
              dashboard: { title: "My week", children: blocks },
              problems: [],
            }),
          }),
        ),
      ),
      expect(role("heading", { name: "Homelab build" })).toExist(),
      expect(text("2000 PLN")).toExist(),
      expect(text("GPU and PSU")).toExist(),
      expect(text("3 of 7")).toExist(),
      expect(role("progressbar", { name: "Research" })).toHaveAttr("aria-valuenow", "40"),
      expect(role("strong")).toHaveText("pick a case"),
      expect(role("heading", { name: "To buy" })).toExist(),
      expect(role("link", { name: "Homelab PC research" })).toHaveAttr(
        "href",
        "/pages/homelab-pc-research",
      ),
      expect(text(/did not show/)).not.toExist(),
    );
  });

  test("parts the parser dropped are mentioned quietly, under what did show", () => {
    scene(
      { update, view: dashboardView() },
      given(
        showing(
          Board.Loaded({
            view: DashboardView.cases.Ready.make({
              dashboard: { title: "My week", children: blocks },
              problems: ["Unknown component Chart"],
            }),
          }),
        ),
      ),
      expect(text("1 part did not show")).toExist(),
      expect(text("Unknown component Chart")).toExist(),
      expect(text("2000 PLN")).toExist(),
    );
  });

  test("before the Main Agent wrote one, it offers a request to send", () => {
    scene(
      { update, view: dashboardView() },
      given(showing(Board.Loaded({ view: DashboardView.cases.Empty.make({}) }))),
      expect(role("heading", { name: "Ask Caw to build your dashboard" })).toExist(),
      click(role("button", { name: "Ask Caw" })),
      expectOutMessage(
        OutMessage.ChoseSuggestion({
          text: "Build my dashboard: what my agents are working on, and the pages I am writing.",
        }),
      ),
    );
  });

  test("a Dashboard that did not parse says so and what went wrong", () => {
    scene(
      { update, view: dashboardView() },
      given(
        showing(
          Board.Loaded({
            view: DashboardView.cases.Invalid.make({ problems: ["Line 1: expected a component"] }),
          }),
        ),
      ),
      expect(role("heading", { name: "The dashboard did not come out right" })).toExist(),
      expect(text("Line 1: expected a component")).toExist(),
    );
  });

  test("while it loads, a placeholder of its shape holds the space", () => {
    scene(
      { update, view: dashboardView() },
      given(showing(Board.Loading())),
      expect(role("status", { name: "Loading the dashboard" })).toExist(),
    );
  });

  test("a Dashboard that did not load can be tried again", () => {
    scene(
      { update, view: dashboardView() },
      given(showing(Board.Failed({ problem: "Unavailable" }))),
      expect(role("heading", { name: "The dashboard did not load" })).toExist(),
      expect(role("button", { name: "Try again" })).toExist(),
    );
  });
});
