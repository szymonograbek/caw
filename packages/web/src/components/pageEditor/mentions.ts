import { Option, Schema } from "effect";

export const MentionAgent = Schema.Struct({
  handle: Schema.String,
  name: Schema.String,
  description: Schema.Option(Schema.String),
});

export type MentionAgent = typeof MentionAgent.Type;

const typedMention = /(?:^|[^\p{L}\p{N}_.@-])@([\p{L}\p{N}-]*)$/u;

export const mentionQuery = (textBeforeCursor: string): Option.Option<string> =>
  Option.fromNullishOr(typedMention.exec(textBeforeCursor)?.[1]);

const suggestionLimit = 6;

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
