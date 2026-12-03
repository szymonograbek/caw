import { PageId, PageWork } from "@caw/plugin-web/page";
import { Option } from "effect";
import { describe, expect, test } from "vitest";
import { entry, shopping } from "../../../testing/fixtures.ts";
import { ancestorsOf, busyPages, flattenTree, pageTree, subpagesOf } from "./pageTree.ts";

const homelab = entry("homelab", "Homelab", Option.none());
const gpu = entry("gpu", "GPU", Option.some("homelab"));
const fans = entry("fans", "Fans", Option.some("gpu"));
const trip = entry("trip", "Trip", Option.none());

const titles = (entries: ReadonlyArray<{ readonly title: string }>) =>
  entries.map((page) => page.title);

describe("the Page tree", () => {
  test("subpages sit under their parent, in the order Caw listed them", () => {
    const tree = pageTree([homelab, gpu, fans, trip]);

    expect(tree.map((node) => node.entry.title)).toEqual(["Homelab", "Trip"]);
    expect(flattenTree(tree).map(({ entry: page, depth }) => `${depth}:${page.title}`)).toEqual([
      "0:Homelab",
      "1:GPU",
      "2:Fans",
      "0:Trip",
    ]);
  });

  test("a Page whose parent is missing stands at the top instead of disappearing", () => {
    const orphan = entry("orphan", "Orphan", Option.some("gone"));

    expect(titles(flattenTree(pageTree([homelab, orphan])).map(({ entry: page }) => page))).toEqual(
      ["Homelab", "Orphan"],
    );
  });

  test("the path to a Page runs from the top down, and stops at a loop", () => {
    expect(titles(ancestorsOf([homelab, gpu, fans], PageId.make("fans")))).toEqual([
      "Homelab",
      "GPU",
    ]);

    const a = entry("a", "A", Option.some("b"));
    const b = entry("b", "B", Option.some("a"));

    expect(titles(ancestorsOf([a, b], PageId.make("a")))).toEqual(["B"]);
  });

  test("a Page's subpages are its direct children only", () => {
    expect(titles(subpagesOf([homelab, gpu, fans], PageId.make("homelab")))).toEqual(["GPU"]);
  });

  test("the busy Pages are the ones an Agent reads or works on", () => {
    const reading = entry("reading", "Reading", Option.none(), PageWork.cases.Reading.make({}));

    const working = entry(
      "working",
      "Working",
      Option.none(),
      PageWork.cases.Working.make({ agentId: shopping.id, agentName: shopping.name }),
    );

    expect(titles(busyPages([homelab, reading, working]))).toEqual(["Reading", "Working"]);
  });
});
