import { assert, it } from "@effect/vitest";
import { Option, Schema } from "effect";
import { describe } from "vitest";
import { MentionAgent, mentionMatches, mentionQuery } from "./mentions.ts";

const Handle = Schema.String.check(Schema.isPattern(/^[a-z0-9-]{0,24}$/u));

/** Text that ends where a mention may start: nothing, a space, a line break or punctuation. */
const Before = Schema.String.check(Schema.isPattern(/^(?:.*[ \n(,:])?$/u));

const Agents = Schema.Array(MentionAgent).check(Schema.isMaxLength(10));

const runs = { arbitrary: { seed: 20261202, runs: 300 } };

describe("typing a mention", () => {
  it.prop(
    "`@` after a space or at the start suggests Agents for what follows it",
    { before: Before, handle: Handle },
    ({ before, handle }) => {
      assert.deepStrictEqual(mentionQuery(`${before}@${handle}`), Option.some(handle));
    },
    runs,
  );

  it.prop(
    "`@` inside a word, as in an email address, suggests no one",
    { word: Schema.String.check(Schema.isPattern(/^[a-z.]*[a-z]$/u)), handle: Handle },
    ({ word, handle }) => {
      assert.deepStrictEqual(mentionQuery(`${word}@${handle}`), Option.none());
    },
    runs,
  );

  it.prop(
    "a space after the handle ends the mention",
    { handle: Handle },
    ({ handle }) => {
      assert.deepStrictEqual(mentionQuery(`@${handle} `), Option.none());
    },
    runs,
  );
});

describe("suggesting Agents", () => {
  it.prop(
    "every suggestion's handle or name contains what the person typed",
    { agents: Agents, query: Handle },
    ({ agents, query }) => {
      for (const agent of mentionMatches(agents, query)) {
        assert.isTrue(
          agent.handle.includes(query) || agent.name.toLowerCase().includes(query),
          `${agent.handle} does not match ${query}`,
        );
      }
    },
    runs,
  );

  it.prop(
    "Agents whose handle starts with the query come first, up to six",
    { agents: Agents, query: Handle },
    ({ agents, query }) => {
      const byHandle = agents.filter((agent) => agent.handle.startsWith(query)).slice(0, 6);

      assert.deepStrictEqual(mentionMatches(agents, query).slice(0, byHandle.length), byHandle);
    },
    runs,
  );
});
