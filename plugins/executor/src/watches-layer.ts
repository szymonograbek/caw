import { BunFileSystem, BunPath } from "@effect/platform-bun";
import { Caw } from "@gloaming/caw-plugin-sdk/plugin";
import { Effect, Layer } from "effect";
import type { Executor } from "./executor.ts";
import { executorCommand } from "./watch-command.ts";
import { WatchStore } from "./watch-store.ts";
import { WatchRunner } from "./watch-runner.ts";

/**
 * The Plugin's work over a given `Executor`: runs Watches when due and
 * registers `caw executor`. Tests pass a fake `Executor`.
 */
export const watchesLayer = (executor: Layer.Layer<Executor>) =>
  Layer.effectDiscard(
    Effect.gen(function* () {
      const caw = yield* Caw;
      const command = yield* executorCommand;

      yield* caw.registerCliCommand(command);
    }),
  ).pipe(
    Layer.provide([
      WatchRunner.layer.pipe(Layer.provide([WatchStore.layer, executor])),
      BunFileSystem.layer,
      BunPath.layer,
    ]),
  );
