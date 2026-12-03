import { assert, describe, it } from "@effect/vitest";
import { Effect, Option } from "effect";
import { Head } from "effect/ui";
import { Story } from "effect/ui/testing";
import { draftKey, entry, page, pageId } from "../../testing/fixtures.ts";
import { OpenedPage } from "../../features/pages/domain/editorPage.ts";
import { PagePageNoDeps } from "./PagePage.ts";

const pagePage = (opened: OpenedPage = OpenedPage.Existing({ pageId })) =>
  Story.make(PagePageNoDeps, { locale: "en", opened, mainAgentName: "Caw" });

describe("the Page route", () => {
  it.effect("the tab shows the Page's own title once it loads", () =>
    Effect.gen(function* () {
      const s = yield* pagePage();

      s.loaded("pages", []).loaded("page", page("", { title: "GPU shortlist" }));
      assert.deepStrictEqual(Story.head(s.current), [Head.title("GPU shortlist")]);
    }),
  );

  it.effect("while the Page loads, the tab shows its title from the list", () =>
    Effect.gen(function* () {
      const s = yield* pagePage();

      s.loaded("pages", [entry(pageId, "Homelab PC research", Option.none())]).keepPending("page");
      assert.deepStrictEqual(Story.head(s.current), [Head.title("Homelab PC research")]);
    }),
  );

  it.effect("an untitled Page is named Page in the tab", () =>
    Effect.gen(function* () {
      const s = yield* pagePage();

      s.loaded("pages", []).loaded("page", page("", { title: "" }));
      assert.deepStrictEqual(Story.head(s.current), [Head.title("Page")]);
    }),
  );

  it.effect("a new Page's draft is named New page in the tab, and loads no Page", () =>
    Effect.gen(function* () {
      const s = yield* pagePage(OpenedPage.New({ draftKey, maybeParentId: Option.none() }));

      s.loaded("pages", []);
      assert.deepStrictEqual(Story.head(s.current), [Head.title("New page")]);
    }),
  );
});
