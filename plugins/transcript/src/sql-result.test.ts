import { describe, expect, it } from "@effect/vitest";
import { formatRows } from "./sql-result.ts";

describe("formatRows", () => {
  it("prints the columns, one JSON array per row and the row count", () => {
    expect(
      formatRows(
        {
          columns: ["seq", "text"],
          rows: [
            [1, "two\nlines"],
            [2, null],
          ],
          stop: "end",
        },
        100,
      ),
    ).toBe(['columns: ["seq","text"]', '[1,"two\\nlines"]', "[2,null]", "2 rows."].join("\n"));
    expect(formatRows({ columns: ["n"], rows: [[7]], stop: "end" }, 100)).toBe(
      'columns: ["n"]\n[7]\n1 row.',
    );
    expect(formatRows({ columns: ["n"], rows: [], stop: "end" }, 100)).toBe(
      'columns: ["n"]\nNo rows.',
    );
  });

  it("says when rows were left out by the row cap or the character cap", () => {
    const rows = [["aaaa"], ["bbbb"], ["cccc"]];

    expect(formatRows({ columns: ["t"], rows, stop: "rows" }, 100)).toBe(
      'columns: ["t"]\n["aaaa"]\n["bbbb"]\n["cccc"]\n3 rows shown, more exist: add LIMIT, OFFSET or a WHERE.',
    );
    expect(formatRows({ columns: ["t"], rows, stop: "end" }, 20)).toBe(
      'columns: ["t"]\n["aaaa"]\n["bbbb"]\nOutput cut at 20 characters after 2 rows: select fewer columns or add LIMIT.',
    );
    expect(formatRows({ columns: ["t"], rows, stop: "chars" }, 100)).toMatch(
      /\nOutput cut at 100 characters after 3 rows: /,
    );
  });
});
