import { Option } from "effect";

/** Words and numbers, as FTS5's unicode61 tokenizer splits them. */
const termPattern = /[\p{L}\p{N}]+/gu;

/**
 * Turns what the agent typed into an FTS5 MATCH expression. Only words and
 * numbers survive, each quoted, so FTS5 syntax (`"`, `*`, `NEAR(`, `-`, `AND`)
 * is searched as text, never parsed. Entries with any term match; the whole
 * phrase is one more alternative, so bm25 ranks an exact phrase above scattered
 * terms. `None` when the query has no terms.
 */
export const toMatchExpression = (query: string): Option.Option<string> => {
  const terms = query.match(termPattern) ?? [];

  if (terms.length === 0) {
    return Option.none();
  }

  const quoted = terms.map((term) => `"${term}"`);
  const alternatives = terms.length > 1 ? [`"${terms.join(" ")}"`, ...quoted] : quoted;

  return Option.some(alternatives.join(" OR "));
};
