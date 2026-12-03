import { describe, it } from "@effect/vitest";
import { Effect, Option, Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Composer } from "./Composer.ts";

const ChatMessage = UiSchema.TaggedEnum({
  UpdatedDraft: { value: Schema.String },
  SubmittedDraft: {},
});

const Chat = Html.component({
  name: "Chat",
  model: Schema.Struct({ draft: Schema.String, sent: Schema.Array(Schema.String) }),
  message: ChatMessage,
}).make({
  init: () => ({ draft: "", sent: [] }),
  update: {
    UpdatedDraft: ($, { value }) => $.evolve({ draft: value }),
    SubmittedDraft: ($) => ({ draft: "", sent: [...$.model.sent, $.model.draft] }),
  },
  view: (h, model) =>
    h.div.children(
      h.ul.attrs({ "aria-label": "Sent" }).children(model.sent.map((text) => h.li.children(text))),
      Composer(h, {
        key: "composer",
        maybeRef: Option.none(),
        label: "Message",
        placeholder: "Write a message",
        value: model.draft,
        onInput: (value) => ChatMessage.UpdatedDraft({ value }),
        onSubmit: ChatMessage.SubmittedDraft(),
        action: "Send",
        actionLabel: "Send",
        onAction: ChatMessage.SubmittedDraft(),
        isActionEnabled: model.draft !== "",
      }),
    ),
});

const box = HtmlLocator.role("textbox", { name: "Message" });
const send = HtmlLocator.role("button", { name: "Send" });

describe("Composer", () => {
  it.effect("Enter sends the draft and empties the box", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Chat, {});

      s.expect(send)
        .toHaveAttribute("aria-disabled", "true")
        .type(box, "Hello")
        .expect(send)
        .toHaveAttribute("aria-disabled", false)
        .keydown(box, "Enter")
        .expect(HtmlLocator.role("listitem"))
        .toHaveText("Hello")
        .expect(box)
        .toHaveValue("");
    }),
  );

  it.effect("Shift+Enter and Enter that ends a composition keep the draft", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Chat, {});

      s.type(box, "Hello")
        .keydown(box, "Enter", { shift: true })
        .expectIgnored()
        .keydown(box, "Enter", { composing: true })
        .expectIgnored()
        .expect(box)
        .toHaveValue("Hello")
        .expect(HtmlLocator.role("listitem"))
        .toBeAbsent();
    }),
  );

  it.effect("the round button sends the draft", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Chat, {});

      s.type(box, "Hi").click(send).expect(HtmlLocator.role("listitem")).toHaveText("Hi");
    }),
  );
});
