import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { PageId } from "../workspace/page.ts";
import { dashboardExample } from "./dashboard-library.ts";
import {
  DashboardView,
  List,
  Metric,
  PageLink,
  Progress,
  Row,
  Section,
  Text,
} from "./dashboard-node.ts";
import { readDashboard } from "./dashboard-reader.ts";

/** One program that uses every component, with every optional argument both given and left out. */
const everyComponent = `root = Dashboard("Home", [today, notes, links])
today = Section("Today", [numbers, Progress("Homelab build", 40)])
numbers = Row([Metric("Budget", "2000 PLN", "3 days left"), Metric("Open pages", "4")])
notes = Section("Notes", [Text("**Buy** a GPU"), List("Next", ["Order the case", "Pick a PSU"])])
links = PageLink("homelab-pc-research", "Homelab PC research")
`;

/** The Ready view's parts, or undefined for another view. */
const ready = (view: DashboardView) =>
  DashboardView.match(view, {
    Empty: () => undefined,
    Invalid: () => undefined,
    Ready: (found) => found,
  });

describe("readDashboard", () => {
  it("reads every component into its Block, field by field", () => {
    expect(readDashboard(everyComponent)).toEqual(
      DashboardView.cases.Ready.make({
        dashboard: {
          title: "Home",
          children: [
            Section.make({
              title: "Today",
              children: [
                Row.make({
                  children: [
                    Metric.make({
                      label: "Budget",
                      value: "2000 PLN",
                      hint: Option.some("3 days left"),
                    }),
                    Metric.make({ label: "Open pages", value: "4", hint: Option.none() }),
                  ],
                }),
                Progress.make({ label: "Homelab build", percent: 40 }),
              ],
            }),
            Section.make({
              title: "Notes",
              children: [
                Text.make({ markdown: "**Buy** a GPU" }),
                List.make({ title: "Next", items: ["Order the case", "Pick a PSU"] }),
              ],
            }),
            PageLink.make({
              pageId: PageId.make("homelab-pc-research"),
              label: "Homelab PC research",
            }),
          ],
        },
        problems: [],
      }),
    );
  });

  it("reads the Guide's example without problems", () => {
    expect(ready(readDashboard(dashboardExample))?.problems).toEqual([]);
  });

  it("is Empty for a blank file", () => {
    expect(readDashboard("  \n")).toEqual(DashboardView.cases.Empty.make({}));
  });

  it("drops a block that does not decode and keeps the rest", () => {
    const view = ready(
      readDashboard(`root = Dashboard("Home", [Progress("Done", 140), Metric("Budget", "2000")])`),
    );

    expect(view?.dashboard).toEqual({
      title: "Home",
      children: [Metric.make({ label: "Budget", value: "2000", hint: Option.none() })],
    });
    expect(view?.problems).toEqual([expect.stringContaining("Progress")]);
  });

  it("names unknown components, mistyped props and unused statements", () => {
    const view = ready(
      readDashboard(`root = Dashboard("Home", [Chart(1), Metric("Budget", 2000)])
spare = Text("never shown")`),
    );

    expect(view?.dashboard).toEqual({ title: "Home", children: [] });
    expect(view?.problems).toEqual([
      expect.stringContaining("Chart"),
      expect.stringContaining("/value"),
      expect.stringContaining("spare"),
    ]);
  });

  it("is Invalid without a Dashboard root", () => {
    expect(readDashboard(`root = Section("Lost", [])`)._tag).toBe("Invalid");
    expect(readDashboard(`this is not a program`)._tag).toBe("Invalid");
  });
});
