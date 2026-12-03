import { describe, it } from "@effect/vitest";
import { Effect, Option } from "effect";
import { HtmlScene } from "effect/ui/html/testing";
import { PageEditor } from "../../features/pages/components/PageEditor.ts";
import { PageEditorEvents } from "../../features/pages/components/pageEditorMessage.ts";
import { OpenedPage } from "../../features/pages/domain/editorPage.ts";
import { draftKey, pageId } from "../../testing/fixtures.ts";
import { PagePageEvents, PagePageNoDeps } from "./PagePage.ts";

describe("a new Page's draft on the Page route", () => {
  it.effect("the draft becoming a Page is passed on, so the app can show its address", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(PagePageNoDeps, {
        locale: "en",
        opened: OpenedPage.New({ draftKey, maybeParentId: Option.none() }),
        mainAgentName: "Caw",
      });

      s.loaded("pages", [])
        .childEmit(
          PageEditor,
          "editor",
          PageEditorEvents.CreatedPage({ pageId, maybeLeaving: Option.none() }),
        )
        .emitted(PagePageEvents.CreatedPage({ pageId, maybeLeaving: Option.none() }));
    }),
  );
});
