import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import { PageId, reservedPageId } from "./page.ts";
import { freshId, newPageOf } from "./page-tree.ts";

describe("a new Page's id", () => {
  it("is the title's slug, numbered when another Page has it", () => {
    expect(freshId("Homelab PC research", new Set())).toBe("homelab-pc-research");
    expect(freshId("Homelab", new Set(["homelab", "homelab-2"]))).toBe("homelab-3");
  });

  it("is never the reserved id, which no Page can have", () => {
    expect(freshId("New", new Set())).toBe("new-2");
    expect(freshId("new!", new Set(["new-2"]))).toBe("new-3");
    expect(Schema.is(PageId)(reservedPageId)).toBe(false);
    expect(Schema.is(PageId)("new-2")).toBe(true);
  });

  it("is page for a title with no letters or digits, such as only emoji", () => {
    expect(freshId("🏡🖥️", new Set())).toBe("page");
    expect(freshId("🏡", new Set(["page"]))).toBe("page-2");
  });

  it.prop(
    "is a valid id that is neither taken nor reserved",
    { title: Schema.String, taken: Schema.Array(PageId) },
    ({ title, taken }) => {
      const id = freshId(title, new Set(taken));

      return Schema.is(PageId)(id) && !taken.includes(id);
    },
  );
});

describe("a new Page made from text", () => {
  it("takes its title from the text's first heading", () => {
    expect(newPageOf("Untitled", "# Homelab\n\nFind a GPU.")).toEqual({
      title: "Homelab",
      content: "# Homelab\n\nFind a GPU.",
    });
  });

  it("gets the given title as its heading when the text has none", () => {
    expect(newPageOf("Untitled", "Find a GPU.")).toEqual({
      title: "Untitled",
      content: "# Untitled\n\nFind a GPU.",
    });
  });
});
