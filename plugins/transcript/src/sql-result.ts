import { Schema } from "effect";
import type { SqlRows } from "./sql-protocol.ts";
import { Row } from "./sql-protocol.ts";

const encodeColumns = Schema.encodeSync(Schema.fromJsonString(Schema.Array(Schema.String)));

const encodeRow = Schema.encodeSync(Schema.fromJsonString(Row));

const plural = (count: number) => (count === 1 ? "1 row" : `${count} rows`);

/**
 * A query's answer as the agent reads it: the column names, one JSON array per
 * row, then a line saying whether rows were left out. Rows stop before the
 * text passes `maxChars`.
 */
export const formatRows = (answer: SqlRows, maxChars: number): string => {
  const lines: Array<string> = [];
  let chars = 0;
  let cut = answer.stop === "chars";

  for (const row of answer.rows) {
    const line = encodeRow(row);

    if (chars + line.length > maxChars) {
      cut = true;
      break;
    }

    lines.push(line);
    chars += line.length + 1;
  }

  const footer = (() => {
    if (cut) {
      return `Output cut at ${maxChars} characters after ${plural(lines.length)}: select fewer columns or add LIMIT.`;
    }

    if (answer.stop === "rows") {
      return `${plural(lines.length)} shown, more exist: add LIMIT, OFFSET or a WHERE.`;
    }

    return lines.length === 0 ? "No rows." : `${plural(lines.length)}.`;
  })();

  return [`columns: ${encodeColumns(answer.columns)}`, ...lines, footer].join("\n");
};
