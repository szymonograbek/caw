import { Option, Schema } from "effect";

/** An Agent the person can mention in the editor by typing `@`. */
export const MentionAgent = Schema.Struct({
  handle: Schema.String,
  name: Schema.String,
  description: Schema.Option(Schema.String),
});

export type MentionAgent = typeof MentionAgent.Type;

/**
 * `@` and the start of a handle, right before the cursor. Like a mention Caw
 * reads, it starts the text or follows a character that cannot be part of a
 * word, so typing an email address suggests no one.
 */
const typedMention = /(?:^|[^\p{L}\p{N}_.@-])@([\p{L}\p{N}-]*)$/u;

/** What the person has typed of a handle, when the text before the cursor ends in a mention. */
export const mentionQuery = (textBeforeCursor: string): Option.Option<string> =>
  Option.fromNullishOr(typedMention.exec(textBeforeCursor)?.[1]);

const suggestionLimit = 6;

/**
 * The Agents whose handle or name match `query`, at most six: those whose
 * handle starts with it first, then those with a word of the name starting
 * with it, then the rest that contain it, each in the order given.
 */
export const mentionMatches = (
  agents: ReadonlyArray<MentionAgent>,
  query: string,
): ReadonlyArray<MentionAgent> => {
  const typed = query.toLowerCase();

  const rank = (agent: MentionAgent): Option.Option<number> => {
    const name = agent.name.toLowerCase();

    if (agent.handle.startsWith(typed)) {
      return Option.some(0);
    }

    if (name.split(/\s+/u).some((word) => word.startsWith(typed))) {
      return Option.some(1);
    }

    if (agent.handle.includes(typed) || name.includes(typed)) {
      return Option.some(2);
    }

    return Option.none();
  };

  const ranked = agents.flatMap((agent) =>
    Option.match(rank(agent), {
      onNone: () => [],
      onSome: (order) => [{ agent, order }],
    }),
  );

  return ranked
    .toSorted((left, right) => left.order - right.order)
    .slice(0, suggestionLimit)
    .map(({ agent }) => agent);
};
