import { describe, expect, it } from "@effect/vitest";
import { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { Schema } from "effect";
import { PageId } from "./page.ts";
import { pagesTouched, presentOn, withClaim, withoutClaim } from "./presence-claims.ts";

const pages = [
  { id: PageId.make("homelab"), path: "/caw/data/web/pages/homelab.md" },
  { id: PageId.make("homelab-2"), path: "/caw/data/web/pages/homelab-2.md" },
  { id: PageId.make("gpu"), path: "/caw/data/web/pages/homelab/gpu.md" },
];

describe("pagesTouched", () => {
  it("finds a Page's file in a file tool's input", () => {
    expect(pagesTouched({ file_path: "/caw/data/web/pages/homelab/gpu.md" }, pages)).toEqual([
      "gpu",
    ]);
  });

  it("finds Page ids in `caw page` commands, and paths in shell commands", () => {
    expect(
      pagesTouched(
        {
          command: 'caw page add "Offers" --parent homelab && cat /caw/data/web/pages/homelab-2.md',
        },
        pages,
      ),
    ).toEqual(["homelab", "homelab-2"]);
    expect(pagesTouched({ command: "caw page comment list 'gpu'" }, pages)).toEqual(["gpu"]);
  });

  it("looks in every string, at any depth", () => {
    expect(
      pagesTouched({ edits: [{ path: "/caw/data/web/pages/homelab.md", n: 1 }], ok: true }, pages),
    ).toEqual(["homelab"]);
  });

  it("does not take one Page's id or file for another's", () => {
    expect(
      pagesTouched(
        { command: "caw page path homelab-2; echo homelab", file: "/caw/data/web/pages/homelab" },
        pages,
      ),
    ).toEqual(["homelab-2"]);
  });
});

const Agent = Schema.Literals(["a1", "a2", "a3"]);

const Claims = Schema.Array(
  Schema.Struct({ key: Schema.Literals(["k1", "k2", "k3", "k4"]), agent: Agent }),
);

describe("presentOn", () => {
  it.prop(
    "lists each Agent holding a claim once, in the order of its first claim",
    { claims: Claims, released: Schema.Literals(["k1", "k2", "k3", "k4"]) },
    ({ claims, released }) => {
      const held = claims
        .map(({ key, agent }) => ({
          key,
          agent: { agentId: AgentId.make(agent), agentName: agent },
        }))
        .reduce(withClaim, []);

      const kept = withoutClaim(held, released);
      const firstArrivals = [...new Set(kept.map((claim) => claim.agent.agentId))];

      return (
        presentOn(kept)
          .map((agent) => agent.agentId)
          .join() === firstArrivals.join() && kept.every((claim) => claim.key !== released)
      );
    },
    { arbitrary: { seed: 20261203 } },
  );
});
