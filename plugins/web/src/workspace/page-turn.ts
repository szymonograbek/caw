import type { HarnessError } from "@gloaming/caw-plugin-sdk/harness";
import type { AgentNotFound } from "@gloaming/caw-plugin-sdk/plugin";
import { Effect, Option } from "effect";

/**
 * The text of a Background Turn about a Page, or None when it failed. A
 * failure is logged once, with `annotations` naming the Page and the Agent,
 * and goes no further: work on a Page never stops for one failed Turn.
 */
export const turnText = (
  turn: Effect.Effect<string, HarnessError | AgentNotFound>,
  annotations: Readonly<Record<string, string>>,
): Effect.Effect<Option.Option<string>> =>
  turn.pipe(
    Effect.asSome,
    Effect.catch((error) =>
      Effect.as(
        Effect.logWarning("A Turn about a Page failed").pipe(
          Effect.annotateLogs({ ...annotations, error: error.message }),
        ),
        Option.none(),
      ),
    ),
    Effect.catchDefect((defect) =>
      Effect.as(
        Effect.logError("A Turn about a Page died").pipe(
          Effect.annotateLogs({ ...annotations, error: String(defect) }),
        ),
        Option.none(),
      ),
    ),
  );
