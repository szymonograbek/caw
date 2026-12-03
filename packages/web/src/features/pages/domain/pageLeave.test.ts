import { assert, describe, it } from "@effect/vitest";
import { DraftSave, PageDraft } from "./pageDraft.ts";
import { leaveOf, PageLeave } from "./pageLeave.ts";

const fresh = "# Untitled\n\n";

describe("leaving a Page", () => {
  it("discards a Page still as creating it wrote, with nothing unsaved", () => {
    assert.deepStrictEqual(
      leaveOf(fresh, PageDraft.Synced(), "Untitled"),
      PageLeave.Discard({ expected: fresh }),
    );
  });

  it("keeps a Page that has text, or that the person renamed", () => {
    assert.deepStrictEqual(
      leaveOf(`${fresh}A GPU\n`, PageDraft.Synced(), "Untitled"),
      PageLeave.Keep(),
    );
    assert.deepStrictEqual(leaveOf("# GPU\n\n", PageDraft.Synced(), "Untitled"), PageLeave.Keep());
    assert.deepStrictEqual(leaveOf("\n\n", PageDraft.Synced(), "Untitled"), PageLeave.Keep());
  });

  it("saves an unsaved edit instead of discarding, while it waits or while it saves", () => {
    const renamed = { base: fresh, text: "# GPU\n\n" };

    assert.deepStrictEqual(
      leaveOf(fresh, PageDraft.Edited({ ...renamed, save: DraftSave.Waiting() }), "Untitled"),
      PageLeave.SaveDraft({ edit: renamed }),
    );
    assert.deepStrictEqual(
      leaveOf(
        fresh,
        PageDraft.Edited({ ...renamed, save: DraftSave.Saving({ sent: renamed.text }) }),
        "Untitled",
      ),
      PageLeave.SaveDraft({ edit: renamed }),
    );
  });
});
