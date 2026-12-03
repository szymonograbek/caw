import { PageWork, WorkspaceEvent } from "@caw/plugin-web/page";
import { assert, describe, it } from "@effect/vitest";
import { pageId } from "../testing/fixtures.ts";
import { GetDashboard } from "./GetDashboard.ts";
import { ListAgents } from "./ListAgents.ts";
import { ListPages } from "./ListPages.ts";
import { staleQueries, WorkspaceChange } from "./workspaceChanges.ts";

const announced = (event: WorkspaceEvent) => staleQueries(WorkspaceChange.Announced({ event }));

describe("what a workspace change makes stale", () => {
  it("a change to the Pages, or to who works on one, reads the Page list again", () => {
    assert.deepStrictEqual(announced(WorkspaceEvent.cases.ChangedPages.make({})), [ListPages]);
    assert.deepStrictEqual(
      announced(
        WorkspaceEvent.cases.ChangedWork.make({ pageId, work: PageWork.cases.Idle.make({}) }),
      ),
      [ListPages],
    );
  });

  it("a Dashboard change reads the Dashboard again, and an Agent added outside the app the Agents", () => {
    assert.deepStrictEqual(announced(WorkspaceEvent.cases.ChangedDashboard.make({})), [
      GetDashboard,
    ]);
    assert.deepStrictEqual(announced(WorkspaceEvent.cases.ChangedAgents.make({})), [ListAgents]);
  });

  it("a connection that comes back after it was lost reads everything again", () => {
    assert.deepStrictEqual(staleQueries(WorkspaceChange.Reconnected()), [
      ListPages,
      GetDashboard,
      ListAgents,
    ]);
  });
});
