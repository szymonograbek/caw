import { AgentSummary } from "@caw/plugin-web/web-agent";
import { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { assert, describe, it } from "@effect/vitest";
import { Option, Schema } from "effect";
import { PageWork } from "@caw/plugin-web/page";
import { agent, entry } from "../../../testing/fixtures.ts";
import {
  AgentMenuChoice,
  agentValue,
  choiceOf,
  CrewWork,
  crewWorkOf,
  newAgentValue,
} from "./agentMenu.ts";
import { crewOf } from "./crew.ts";

describe("the agent menu's choices", () => {
  it.prop(
    "every Agent on the menu is chosen by its own row",
    { agents: Schema.Array(AgentSummary) },
    ({ agents }) => {
      const crew = crewOf(agents, Option.none(), []);

      for (const member of crew) {
        assert.deepStrictEqual(
          choiceOf(agentValue(member.agent.id), crew),
          Option.some(AgentMenuChoice.Agent({ agentId: member.agent.id })),
        );
      }
    },
  );

  it("an Agent whose id reads like an action is still that Agent", () => {
    const lookalike = agent(newAgentValue, "Lookalike");
    const crew = crewOf([lookalike], Option.none(), []);

    assert.deepStrictEqual(
      choiceOf(agentValue(lookalike.id), crew),
      Option.some(AgentMenuChoice.Agent({ agentId: lookalike.id })),
    );
    assert.deepStrictEqual(choiceOf(newAgentValue, crew), Option.some(AgentMenuChoice.NewAgent()));
  });

  it("a row for an Agent no longer on the menu chooses nothing", () => {
    assert.deepStrictEqual(choiceOf(agentValue(AgentId.make("gone")), []), Option.none());
  });
});

const caw = agent("7d0c4b6e-1f2a-4c3d-8e9f-0a1b2c3d4e5f", "Caw");
const wren = agent("5c1a2b3d-0000-4000-8000-000000000003", "Wren");
const atlas = agent("0b6f1d0e-6a4f-4c8e-9a51-6f0e2c1b7d3a", "Atlas");

const working = (id: string, title: string, worker: AgentSummary) =>
  entry(
    id,
    title,
    Option.none(),
    PageWork.cases.Working.make({ agentId: worker.id, agentName: worker.name }),
  );

const busyNames = (work: Option.Option<CrewWork>) =>
  Option.map(
    work,
    CrewWork.$match({
      One: ({ member }) => [member.agent.name],
      Several: ({ busy }) => busy.map(({ member }) => member.agent.name),
    }),
  );

const workOf = (entries: ReadonlyArray<ReturnType<typeof entry>>) =>
  crewWorkOf(crewOf([atlas, caw, wren], Option.some(caw), entries));

describe("who the top bar says is at work", () => {
  it("nobody, while no Agent is at work", () => {
    assert.deepStrictEqual(workOf([entry("gear", "Gear", Option.none())]), Option.none());
  });

  it("the one Agent at work, with what it is doing", () => {
    const work = workOf([
      entry("snacks", "Trail snacks", Option.none(), PageWork.cases.Reading.make({})),
    ]);

    assert.isTrue(Option.exists(work, CrewWork.$is("One")));
    assert.deepStrictEqual(busyNames(work), Option.some(["Caw"]));
  });

  it("every Agent at work, in crew order, once a second one starts", () => {
    const one = workOf([working("gear", "Gear checklist", wren)]);
    const two = workOf([working("gear", "Gear checklist", wren), working("trip", "Trip", atlas)]);

    assert.deepStrictEqual(busyNames(one), Option.some(["Wren"]));
    assert.isTrue(Option.exists(two, CrewWork.$is("Several")));
    assert.deepStrictEqual(busyNames(two), Option.some(["Atlas", "Wren"]));
  });
});
