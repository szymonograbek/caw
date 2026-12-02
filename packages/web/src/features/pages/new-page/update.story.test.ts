import { Dialog } from "@foldkit/ui";
import { Option } from "effect";
import { Command, expectOutMessage, given, message, model, story } from "foldkit/story";
import { describe, expect, test } from "vitest";
import { page, pageId } from "../page-fixture.ts";
import { CreatePage } from "./command.ts";
import { Message, OutMessage } from "./message.ts";
import { init, open, update } from "./update.ts";

describe("New page", () => {
  test("a subpage is created under the Page it was added from, with the trimmed title", () => {
    const created = page("", { parentId: Option.some(pageId) });

    story(
      update,
      given(open(Option.some(pageId))(init()).model),
      message(Message.UpdatedTitle({ value: "  GPU  " })),
      message(Message.SubmittedForm()),
      Command.expectExact(CreatePage({ page: { title: "GPU", parentId: Option.some(pageId) } })),
      Command.resolve(CreatePage, Message.SucceededCreatePage({ page: created })),
      expectOutMessage(OutMessage.CreatedPage({ page: created })),
      Command.resolve(Dialog.CloseDialog, Dialog.Message.CompletedCloseDialog()),
    );
  });

  test("choosing no parent makes a top-level Page, and a blank title creates nothing", () => {
    story(
      update,
      given(init()),
      message(Message.SelectedParent({ value: pageId })),
      model((form) => expect(form.maybeParentId).toEqual(Option.some(pageId))),
      message(Message.SelectedParent({ value: "" })),
      model((form) => expect(form.maybeParentId).toEqual(Option.none())),
      message(Message.UpdatedTitle({ value: "   " })),
      message(Message.SubmittedForm()),
      Command.expectNone(),
    );
  });
});
