import { slugOf } from "./slug.ts";

/** How the person names an Agent on a Page: `@` and the Agent's name as a slug. */
export const handleOf = (agentName: string): string => slugOf(agentName);

/**
 * `@handle` at the start of the text or after a character that is not part of
 * a word, so an email address such as `me@shop.com` names no one.
 */
const mention = /(?<![\p{L}\p{N}_.@-])@([a-z0-9]+(?:-[a-z0-9]+)*)/giu;

const mentionsIn = (text: string): ReadonlySet<string> =>
  new Set(Array.from(text.matchAll(mention), (match) => (match[1] ?? "").toLowerCase()));

/**
 * The handles `added` mentions that `reviewed` did not, in the order they
 * first appear, so a mention is acted on once.
 */
export const newMentions = ({
  reviewed,
  added,
}: {
  readonly reviewed: string;
  readonly added: string;
}): ReadonlyArray<string> => {
  const before = mentionsIn(reviewed);

  return [...mentionsIn(added)].filter((handle) => !before.has(handle));
};
