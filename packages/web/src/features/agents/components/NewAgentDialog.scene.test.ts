import { describe, it } from "@effect/vitest";
import { AgentDescription } from "@gloaming/caw-plugin-sdk/agent";
import { Effect, Option } from "effect";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { agent } from "../../../testing/fixtures.ts";
import {
  CreateAgent,
  NewAgentDialogEvents,
  NewAgentDialogMessage,
  NewAgentDialogNoDeps,
} from "./NewAgentDialog.ts";

const atlas = agent("0b6f1d0e-6a4f-4c8e-9a51-6f0e2c1b7d3a", "Atlas");

const name = HtmlLocator.role("textbox", { name: "Name" });
const description = HtmlLocator.role("textbox", { name: "Description" });
const purpose = HtmlLocator.role("textbox", { name: "Purpose" });
const create = HtmlLocator.role("button", { name: "Create agent" });

const descriptionHint =
  "Optional. A short summary shown next to the agent and used to pick the right agent for work on a Page.";

const newAgentDialog = () => HtmlScene.make(NewAgentDialogNoDeps, { locale: "en" });

describe("New agent dialog", () => {
  it.effect("opens as a labelled dialog with its fields and their hints", () =>
    Effect.gen(function* () {
      const s = yield* newAgentDialog();

      s.expect(HtmlLocator.role("dialog", { name: "New agent" }))
        .toExist()
        .expect(name)
        .toHaveAttribute("placeholder", "e.g. Atlas")
        .expect(description)
        .toHaveAttributes({
          placeholder: "e.g. Plans my week and keeps my notes tidy",
          rows: "2",
        })
        .expect(Locator.text(descriptionHint))
        .toExist()
        .expect(purpose)
        .toHaveAttribute(
          "placeholder",
          "e.g. Check my calendar before planning anything. Keep notes short.",
        )
        .expect(
          Locator.text(
            "Optional. Instructions the agent always follows, such as how to work and what to know about you.",
          ),
        )
        .toExist()
        .expect(create)
        .toHaveAttribute("aria-disabled", "true");
    }),
  );

  it.effect("Enter in the description creates the agent instead of starting a new line", () =>
    Effect.gen(function* () {
      const s = yield* newAgentDialog();

      s.type(name, "Atlas")
        .type(description, "Plans my week")
        .keydown(description, "Enter")
        .expectExact(
          CreateAgent.make({
            agent: {
              name: "Atlas",
              purpose: Option.none(),
              description: Option.some(AgentDescription.make("Plans my week")),
            },
          }),
        )
        .expect(description)
        .toHaveValue("Plans my week")
        .resolve(CreateAgent, NewAgentDialogMessage.SucceededCreateAgent({ agent: atlas }))
        .emitted(NewAgentDialogEvents.CreatedAgent({ agent: atlas }));
    }),
  );

  it.effect("the hint counts the characters left only near the limit, and those over it", () =>
    Effect.gen(function* () {
      const s = yield* newAgentDialog();

      s.type(description, "x".repeat(179))
        .expect(Locator.text(descriptionHint))
        .toExist()
        .type(description, "x".repeat(199))
        .expect(Locator.text(`${descriptionHint} 1 character left.`))
        .toExist()
        .type(description, "x".repeat(203))
        .expect(Locator.text(`${descriptionHint} 3 characters too many.`))
        .toExist();
    }),
  );

  it.effect("Create agent waits for a name and for a description Caw would take", () =>
    Effect.gen(function* () {
      const s = yield* newAgentDialog();

      s.type(name, "Atlas")
        .expect(create)
        .toHaveAttribute("aria-disabled", false)
        .type(description, "x".repeat(201))
        .expect(create)
        .toHaveAttribute("aria-disabled", "true")
        .submit(name)
        .expectNone()
        .type(description, "Plans my week")
        .expect(create)
        .toHaveAttribute("aria-disabled", false);
    }),
  );

  it.effect("submitting creates the Agent, shows it working, then reports it", () =>
    Effect.gen(function* () {
      const s = yield* newAgentDialog();

      s.type(name, "  Atlas ")
        .click(create)
        .expectExact(
          CreateAgent.make({
            agent: { name: "Atlas", purpose: Option.none(), description: Option.none() },
          }),
        )
        .expect(HtmlLocator.role("button", { name: "Creating…" }))
        .toHaveAttribute("aria-disabled", "true")
        .expect(HtmlLocator.role("button", { name: "Cancel" }))
        .toHaveAttribute("aria-disabled", "true")
        .resolve(CreateAgent, NewAgentDialogMessage.SucceededCreateAgent({ agent: atlas }))
        .emitted(NewAgentDialogEvents.CreatedAgent({ agent: atlas }));
    }),
  );

  it.effect("a failure says why, and dismissing it clears the notice", () =>
    Effect.gen(function* () {
      const s = yield* newAgentDialog();

      s.type(name, "Atlas")
        .click(create)
        .resolve(CreateAgent, NewAgentDialogMessage.FailedCreateAgent({ problem: "Unavailable" }))
        .expect(HtmlLocator.role("alert"))
        .toHaveText("Caw is not reachable. Check that the daemon is running.")
        .expect(name)
        .toHaveValue("Atlas")
        .click(HtmlLocator.role("button", { name: "Dismiss" }))
        .expect(HtmlLocator.role("alert"))
        .toBeAbsent();
    }),
  );

  it.effect("Cancel asks the parent to close it", () =>
    Effect.gen(function* () {
      const s = yield* newAgentDialog();

      s.type(name, "Atlas")
        .click(HtmlLocator.role("button", { name: "Cancel" }))
        .emitted(NewAgentDialogEvents.RequestedClose());
    }),
  );
});
