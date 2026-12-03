import { PageEntry } from "@caw/plugin-web/page";
import { AgentSummary } from "@caw/plugin-web/web-agent";
import { assert, describe, it } from "@effect/vitest";
import { Option, Schema } from "effect";
import { crewOf } from "./crew.ts";

const Agents = Schema.Array(AgentSummary);

const groundsOf = (
  agents: ReadonlyArray<AgentSummary>,
  maybeMain: Option.Option<AgentSummary>,
  entries: ReadonlyArray<PageEntry>,
) => new Map(crewOf(agents, maybeMain, entries).map((member) => [member.agent.id, member.ground]));

describe("the crew's crows", () => {
  it.prop(
    "adding or removing other Agents leaves every remaining Agent's crow as it was",
    { kept: Agents, others: Agents, entries: Schema.Array(PageEntry) },
    ({ kept, others, entries }) => {
      const keptIds = new Set(kept.map((agent) => agent.id));
      const strangers = others.filter((agent) => !keptIds.has(agent.id));
      const before = groundsOf(kept, Option.none(), entries);
      const withOthers = groundsOf([...strangers, ...kept, ...strangers], Option.none(), entries);

      for (const [id, ground] of before) {
        assert.strictEqual(withOthers.get(id), ground);
      }
    },
  );

  it.prop(
    "which Agent is the Main Agent does not change anyone's crow",
    { agents: Agents, entries: Schema.Array(PageEntry) },
    ({ agents, entries }) => {
      const plain = groundsOf(agents, Option.none(), entries);

      for (const main of agents) {
        for (const [id, ground] of groundsOf(agents, Option.some(main), entries)) {
          assert.strictEqual(plain.get(id), ground);
        }
      }
    },
  );
});
