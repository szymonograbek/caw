import { describe, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import type { AvatarItem } from "./Avatar.ts";
import { AvatarStack } from "./Avatar.ts";

const names = ["Ada", "Bea", "Cy", "Dee", "Eve"];

const Present = Html.component({
  name: "Present",
  props: Schema.Struct({ count: Schema.Finite }),
  model: Schema.Struct({}),
  message: UiSchema.TaggedEnum({}),
}).make({
  init: () => ({}),
  update: {},
  view: (h) =>
    AvatarStack(h, {
      label: "Here now",
      items: names
        .slice(0, h.props.count)
        .map((name): AvatarItem => ({ id: name, ground: "Pine", label: name })),
      overflow: (hidden) => ({ text: `+${hidden.length}`, label: `${hidden.length} more` }),
    }),
});

const avatar = (name: string) => HtmlLocator.role("img", { name });

describe("AvatarStack", () => {
  it.effect("four Agents all fit", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Present, { count: 4 });

      s.expect(HtmlLocator.role("group", { name: "Here now" }))
        .toExist()
        .expect(avatar("Dee"))
        .toHaveAttribute("title", "Dee")
        .expect(HtmlLocator.role("img", { name: /more/ }))
        .toBeAbsent();
    }),
  );

  it.effect("past four, the last place sums up the rest", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Present, { count: 5 });

      s.expect(avatar("Cy"))
        .toExist()
        .expect(avatar("Dee"))
        .toBeAbsent()
        .expect(avatar("2 more"))
        .toHaveAttribute("title", "Dee\nEve")
        .expect(avatar("2 more"))
        .toHaveText("+2");
    }),
  );
});
