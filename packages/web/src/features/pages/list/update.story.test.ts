import { PageWork } from "@caw/plugin-web/page";
import { Option } from "effect";
import { Command, given, message, model, story } from "foldkit/story";
import { describe, expect, test } from "vitest";
import { Refresh } from "../../../shared/refresh.ts";
import { entry, pageId, shopping } from "../page-fixture.ts";
import { LoadPages } from "./command.ts";
import { Message } from "./message.ts";
import { PageList } from "./model.ts";
import { changed, changedWork, update } from "./update.ts";

const research = entry(pageId, "Homelab PC research", Option.none());

describe("the Page list", () => {
  test("a change during a load is read once that load answers, one load at a time", () => {
    const loaded = { list: PageList.Loaded({ entries: [] }), refresh: Refresh.Idle() };

    story(
      update,
      given(changed(changed(loaded).model).model),
      message(Message.SucceededLoadPages({ entries: [] })),
      Command.expectExact(LoadPages()),
      Command.resolve(LoadPages, Message.SucceededLoadPages({ entries: [research] })),
      model((pageList) => expect(pageList.list).toEqual(PageList.Loaded({ entries: [research] }))),
    );
  });

  test("who works on a Page changes in place", () => {
    const working = PageWork.cases.Working.make({ agentId: shopping.id, agentName: shopping.name });
    const listed = { list: PageList.Loaded({ entries: [research] }), refresh: Refresh.Idle() };

    expect(changedWork(listed, pageId, working).list).toEqual(
      PageList.Loaded({ entries: [entry(pageId, "Homelab PC research", Option.none(), working)] }),
    );
  });
});
