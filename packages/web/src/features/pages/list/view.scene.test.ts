import { PageWork } from "@caw/plugin-web/page";
import { Option } from "effect";
import {
  click,
  expect,
  expectOutMessage,
  given,
  role,
  scene,
  text,
  withViewInputs,
} from "foldkit/scene";
import { describe, test } from "vitest";
import { Refresh } from "../../../shared/refresh.ts";
import { entry, shopping } from "../page-fixture.ts";
import { OutMessage } from "./message.ts";
import type { Model } from "./model.ts";
import { PageList } from "./model.ts";
import { update } from "./update.ts";
import { view } from "./view.ts";

const pagesView = withViewInputs(view, { locale: "en", mainAgentName: "Caw" });

const listing = (list: PageList): Model => ({ list, refresh: Refresh.Idle() });

describe("Pages index", () => {
  test("Pages show in their tree, each with who is busy with it", () => {
    scene(
      { update, view: pagesView() },
      given(
        listing(
          PageList.Loaded({
            entries: [
              entry("homelab", "Homelab", Option.none(), PageWork.cases.Reading.make({})),
              entry(
                "gpu",
                "GPU",
                Option.some("homelab"),
                PageWork.cases.Working.make({ agentId: shopping.id, agentName: shopping.name }),
              ),
              entry("trip", "Trip", Option.none()),
            ],
          }),
        ),
      ),
      expect(role("link", { name: /Homelab/ })).toHaveAttr("href", "/pages/homelab"),
      expect(text("Caw is reading")).toExist(),
      expect(text("Shopping is working")).toExist(),
      expect(role("link", { name: "Trip" })).toHaveAttr("href", "/pages/trip"),
    );
  });

  test("fifty Pages with long titles all show", () => {
    const longTitle = "A very long page title that goes on ".repeat(6);

    scene(
      { update, view: pagesView() },
      given(
        listing(
          PageList.Loaded({
            entries: Array.from({ length: 50 }, (_, index) =>
              entry(`page-${index}`, `${longTitle}${index}`, Option.none()),
            ),
          }),
        ),
      ),
      expect(role("link", { name: `${longTitle}0` })).toExist(),
      expect(role("link", { name: `${longTitle}49` })).toExist(),
    );
  });

  test("with no Pages yet it invites the first one", () => {
    scene(
      { update, view: pagesView() },
      given(listing(PageList.Loaded({ entries: [] }))),
      expect(role("heading", { name: "Write down what you need" })).toExist(),
      click(role("button", { name: "Create your first page" })),
      expectOutMessage(OutMessage.RequestedNewPage()),
    );
  });

  test("New page asks the parent for the dialog", () => {
    scene(
      { update, view: pagesView() },
      given(listing(PageList.Loading())),
      expect(role("status", { name: "Loading pages" })).toExist(),
      click(role("button", { name: "New page" })),
      expectOutMessage(OutMessage.RequestedNewPage()),
    );
  });
});
