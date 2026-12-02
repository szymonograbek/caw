import { it } from "@effect/vitest";
import { Effect, Fiber, Option, Stream } from "effect";
import { TestClock } from "effect/testing";
import { describe, expect } from "vitest";
import { openPage, syncedPage } from "../page-fixture.ts";
import { Message } from "./message.ts";
import { Draft } from "./model.ts";
import { subscriptions } from "./subscription.ts";

const { autosave } = subscriptions;

describe("autosave", () => {
  it.effect("asks for the save only after the person has paused for a second", () =>
    Effect.gen(function* () {
      const dependencies = autosave.modelToDependencies(
        openPage(Draft.Unsaved({ base: "", draft: "Find a GPU" })),
      );

      const fiber = yield* Effect.forkChild(
        Stream.runCollect(autosave.dependenciesToStream(dependencies)),
      );

      yield* TestClock.adjust("999 millis");
      expect(fiber.pollUnsafe()).toBeUndefined();

      yield* TestClock.adjust("1 millis");
      expect(yield* Fiber.join(fiber)).toEqual([Message.ElapsedSaveDelay()]);
    }),
  );

  it.effect(
    "each keystroke restarts the wait, and nothing waits while the text is saved or saving",
    () =>
      Effect.sync(() => {
        const pending = (draft: Draft) =>
          autosave.modelToDependencies(openPage(draft)).maybePendingDraft;

        expect(pending(Draft.Unsaved({ base: "", draft: "Find" }))).not.toEqual(
          pending(Draft.Unsaved({ base: "", draft: "Find a" })),
        );
        expect(pending(Draft.Saving({ base: "", sent: "Find", draft: "Find" }))).toEqual(
          Option.none(),
        );
        expect(autosave.modelToDependencies(syncedPage("Find")).maybePendingDraft).toEqual(
          Option.none(),
        );
      }),
  );
});
