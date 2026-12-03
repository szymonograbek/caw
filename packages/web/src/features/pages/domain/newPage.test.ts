import { assert, describe, it } from "@effect/vitest";
import { isUntouched } from "./newPage.ts";

describe("a Page created with one click", () => {
  it("is untouched while its content is what creating it wrote", () => {
    assert.isTrue(isUntouched("# Untitled\n\n", "Untitled"));
  });

  it("is touched once it has a name, any text, or other whitespace", () => {
    assert.isFalse(isUntouched("# GPU\n\n", "Untitled"));
    assert.isFalse(isUntouched("# Untitled\n\nA GPU", "Untitled"));
    assert.isFalse(isUntouched("A GPU\n\n# Untitled", "Untitled"));
    assert.isFalse(isUntouched("# Untitled\n", "Untitled"));
    assert.isFalse(isUntouched("", "Untitled"));
  });
});
