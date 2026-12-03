import { assert, describe, it } from "@effect/vitest";
import { AgentDescription } from "@gloaming/caw-plugin-sdk/agent";
import { Effect, Option } from "effect";
import { Story } from "effect/ui/testing";
import { Submission } from "#domain/submission";
import { agent } from "../../../testing/fixtures.ts";
import {
  CreateAgent,
  NewAgentDialogEvents,
  NewAgentDialogMessage,
  NewAgentDialogNoDeps,
} from "./NewAgentDialog.ts";

const atlas = agent("0b6f1d0e-6a4f-4c8e-9a51-6f0e2c1b7d3a", "Atlas");

const newAgentDialog = () => Story.make(NewAgentDialogNoDeps, { locale: "en" });

describe("New agent", () => {
  it.effect("creates the Agent from the trimmed name and tells the parent which one", () =>
    Effect.gen(function* () {
      const s = yield* newAgentDialog();

      s.send(NewAgentDialogMessage.UpdatedName({ value: "  Atlas " }))
        .send(NewAgentDialogMessage.SubmittedForm())
        .expectExact(
          CreateAgent.make({
            agent: { name: "Atlas", purpose: Option.none(), description: Option.none() },
          }),
        )
        .resolve(CreateAgent, NewAgentDialogMessage.SucceededCreateAgent({ agent: atlas }))
        .emitted(NewAgentDialogEvents.CreatedAgent({ agent: atlas }));
    }),
  );

  it.effect("turns every line break in the description into a space", () =>
    Effect.gen(function* () {
      const s = yield* newAgentDialog();

      s.send(NewAgentDialogMessage.UpdatedDescription({ value: "Plans\r\nmy\rweek\n" }));
      assert.strictEqual(s.model.description, "Plans my week ");
    }),
  );

  it.effect("sends the trimmed description and purpose, and holds back one Caw would refuse", () =>
    Effect.gen(function* () {
      const s = yield* newAgentDialog();

      s.send(NewAgentDialogMessage.UpdatedName({ value: "Atlas" }))
        .send(NewAgentDialogMessage.UpdatedDescription({ value: "x".repeat(201) }))
        .send(NewAgentDialogMessage.SubmittedForm())
        .expectNone()
        .send(NewAgentDialogMessage.UpdatedDescription({ value: "  Plans my\nweek " }))
        .send(NewAgentDialogMessage.UpdatedPurpose({ value: " Keeps my notes in order " }))
        .send(NewAgentDialogMessage.SubmittedForm())
        .expectExact(
          CreateAgent.make({
            agent: {
              name: "Atlas",
              purpose: Option.some("Keeps my notes in order"),
              description: Option.some(AgentDescription.make("Plans my week")),
            },
          }),
        )
        .resolve(CreateAgent, NewAgentDialogMessage.FailedCreateAgent({ problem: "Unavailable" }));
      assert.deepStrictEqual(s.model.submission, Submission.Failed({ problem: "Unavailable" }));
    }),
  );

  it.effect("a blank name creates nothing", () =>
    Effect.gen(function* () {
      const s = yield* newAgentDialog();

      s.send(NewAgentDialogMessage.UpdatedName({ value: "   " }))
        .send(NewAgentDialogMessage.SubmittedForm())
        .expectNone();
    }),
  );

  it.effect("while Caw creates the Agent, a second submit and every close request wait", () =>
    Effect.gen(function* () {
      const s = yield* newAgentDialog();

      s.send(NewAgentDialogMessage.UpdatedName({ value: "Atlas" }))
        .send(NewAgentDialogMessage.SubmittedForm())
        .expectExact(CreateAgent)
        .keepPending(CreateAgent)
        .send(NewAgentDialogMessage.SubmittedForm())
        .send(NewAgentDialogMessage.ClickedCancel())
        .send(NewAgentDialogMessage.RequestedCloseDialog({ reason: "escape-key" }))
        .expectExact(CreateAgent)
        .resolve(CreateAgent, NewAgentDialogMessage.FailedCreateAgent({ problem: "Rejected" }))
        .send(NewAgentDialogMessage.RequestedCloseDialog({ reason: "outside-press" }))
        .emitted(NewAgentDialogEvents.RequestedClose());
    }),
  );

  it.effect("dismissing the problem goes back to editing, and a retry sends again", () =>
    Effect.gen(function* () {
      const s = yield* newAgentDialog();

      s.send(NewAgentDialogMessage.UpdatedName({ value: "Atlas" }))
        .send(NewAgentDialogMessage.SubmittedForm())
        .resolve(CreateAgent, NewAgentDialogMessage.FailedCreateAgent({ problem: "Unavailable" }))
        .send(NewAgentDialogMessage.ClickedDismissProblem());
      assert.deepStrictEqual(s.model.submission, Submission.Editing());

      s.send(NewAgentDialogMessage.SubmittedForm())
        .resolve(CreateAgent, NewAgentDialogMessage.SucceededCreateAgent({ agent: atlas }))
        .emitted(NewAgentDialogEvents.CreatedAgent({ agent: atlas }));
    }),
  );
});
