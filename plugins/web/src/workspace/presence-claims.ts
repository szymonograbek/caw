import type { Schema } from "effect";
import { Predicate } from "effect";
import type { PageId, PresentAgent } from "./page.ts";

/*
 * Who is on a Page, as pure data. An Agent is present while it holds a
 * claim on the Page: one per Turn Caw started about the Page, and one per
 * Session whose tools touched the Page's file or ran `caw page` on it.
 */

/** One reason an Agent is on a Page; `key` names the Turn or Session, so it is released once. */
export interface Claim {
  readonly key: string;
  readonly agent: PresentAgent;
}

/** The Agents holding claims, each once, in the order they first arrived. */
export const presentOn = (claims: ReadonlyArray<Claim>): ReadonlyArray<PresentAgent> => {
  const seen = new Set<string>();
  const present: Array<PresentAgent> = [];

  for (const { agent } of claims) {
    if (!seen.has(agent.agentId)) {
      seen.add(agent.agentId);
      present.push(agent);
    }
  }

  return present;
};

/** Adds the claim unless the same key already holds one. */
export const withClaim = (claims: ReadonlyArray<Claim>, claim: Claim): ReadonlyArray<Claim> =>
  claims.some((held) => held.key === claim.key) ? claims : [...claims, claim];

export const withoutClaim = (claims: ReadonlyArray<Claim>, key: string): ReadonlyArray<Claim> =>
  claims.filter((held) => held.key !== key);

/** Of JSON values, exactly the arrays are JSON arrays, and the other objects JSON objects. */
const isJsonArray = (value: Schema.Json): value is Schema.JsonArray => Array.isArray(value);

const isJsonObject = (value: Schema.Json): value is Schema.JsonObject => Predicate.isObject(value);

/** Every string in a tool call's input, at any depth. */
const stringsIn = (value: Schema.Json): ReadonlyArray<string> => {
  if (Predicate.isString(value)) {
    return [value];
  }

  if (isJsonArray(value)) {
    return value.flatMap(stringsIn);
  }

  if (isJsonObject(value)) {
    return Object.values(value).flatMap(stringsIn);
  }

  return [];
};

/** The words after each `caw page` in a shell command, without quotes. */
const pageCommandWords = (text: string): ReadonlyArray<string> =>
  Array.from(text.matchAll(/\bcaw\s+page\s+([^\n;&|]*)/g), (match) => match[1] ?? "").flatMap(
    (words) => words.split(/\s+/).map((word) => word.replace(/^["']|["']$/g, "")),
  );

/**
 * The Pages a tool call's input points at: a Page whose file path appears in
 * any of its strings, such as a Read or Edit of the file or a shell command
 * on it, or whose id is a word of a `caw page` command.
 */
export const pagesTouched = (
  input: Schema.Json,
  pages: ReadonlyArray<{ readonly id: PageId; readonly path: string }>,
): ReadonlyArray<PageId> => {
  const strings = stringsIn(input);
  const words = new Set(strings.flatMap(pageCommandWords));

  return pages.flatMap((page) =>
    words.has(page.id) || strings.some((text) => text.includes(page.path)) ? [page.id] : [],
  );
};
