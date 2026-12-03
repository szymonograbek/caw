import { PageWork, WorkspaceEvent } from "@caw/plugin-web/page";
import { assert, describe, it } from "@effect/vitest";
import { pageId } from "../testing/fixtures.ts";
import { GetDashboard } from "./GetDashboard.ts";
import { GetPage } from "./GetPage.ts";
import { ListAgents } from "./ListAgents.ts";
import { ListCommentThreads } from "./ListCommentThreads.ts";
import { ListPages } from "./ListPages.ts";
import { staleQueries, WorkspaceChange } from "./workspaceChanges.ts";

const announced = (event: WorkspaceEvent) => staleQueries(WorkspaceChange.Announced({ event }));

describe("what a workspace change makes stale", () => {
  it("a change to the Pages reads the Page list again, and one to who works on a Page that Page too", () => {
    assert.deepStrictEqual(announced(WorkspaceEvent.cases.ChangedPages.make({})), [ListPages]);
    assert.deepStrictEqual(
      announced(
        WorkspaceEvent.cases.ChangedWork.make({ pageId, work: PageWork.cases.Idle.make({}) }),
      ),
      [ListPages, GetPage.entry({ pageId })],
    );
  });

  it("a change to a Page's text or to who is on it reads that Page again, and one to its comments its threads", () => {
    assert.deepStrictEqual(announced(WorkspaceEvent.cases.ChangedPage.make({ pageId })), [
      GetPage.entry({ pageId }),
    ]);
    assert.deepStrictEqual(
      announced(WorkspaceEvent.cases.ChangedPresence.make({ pageId, present: [] })),
      [GetPage.entry({ pageId })],
    );
    assert.deepStrictEqual(announced(WorkspaceEvent.cases.ChangedComments.make({ pageId })), [
      ListCommentThreads.entry({ pageId }),
    ]);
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
      GetPage,
      ListCommentThreads,
    ]);
  });
});
