import { assert, describe, it } from "@effect/vitest";
import { isUntouched } from "./newPage.ts";

describe("a Page created with one click", () => {
  it("is untouched while it has its first title and nothing under it", () => {
    assert.isTrue(isUntouched({ title: "Untitled", content: "# Untitled\n\n" }, "Untitled"));
    assert.isTrue(isUntouched({ title: "Untitled", content: "# Untitled" }, "Untitled"));
  });

  it("is touched once it has a name or any text", () => {
    assert.isFalse(isUntouched({ title: "GPU", content: "# GPU\n\n" }, "Untitled"));
    assert.isFalse(isUntouched({ title: "Untitled", content: "# Untitled\n\nA GPU" }, "Untitled"));
    assert.isFalse(isUntouched({ title: "Untitled", content: "A GPU\n\n# Untitled" }, "Untitled"));
  });
});
