import type { HarnessError } from "@gloaming/caw-plugin-sdk/harness";
import { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import type { AgentNotFound } from "@gloaming/caw-plugin-sdk/plugin";
import { Caw, PluginContext } from "@gloaming/caw-plugin-sdk/plugin";
import type { Duration } from "effect";
import { Context, DateTime, Effect, Layer, Option, Ref, Schema } from "effect";
import { dreamPrompt } from "./dream-prompt.ts";

export class AlreadyDreaming extends Schema.TaggedError<
  AlreadyDreaming,
  { readonly brand: unique symbol }
>()("AlreadyDreaming", { agentId: AgentId }) {}

/** Where one Agent stands. */
export interface DreamStatus {
  /** When something was last said in one of its Conversations. */
  readonly lastActivityAt: Option.Option<DateTime.Utc>;
  /** When its last successful Dream began. */
  readonly lastDreamAt: Option.Option<DateTime.Utc>;
  readonly dreaming: boolean;
}

const activityKey = (agentId: AgentId) => `activity:${agentId}`;

const dreamKey = (agentId: AgentId) => `dream:${agentId}`;

const Time = Schema.DateTimeUtcFromString;

/**
 * Runs Dreams, at most one per Agent at a time, and keeps per Agent when it
 * was last active and when its last Dream began.
 */
export class Dreamer extends Context.Service<
  Dreamer,
  {
    /** Something was said in one of the Agent's Conversations just now. */
    readonly noteActivity: (agentId: AgentId) => Effect.Effect<void>;
    /** Runs one Dream now and returns its summary. */
    readonly dream: (
      agentId: AgentId,
    ) => Effect.Effect<string, AlreadyDreaming | HarnessError | AgentNotFound>;
    readonly status: (agentId: AgentId) => Effect.Effect<DreamStatus>;
    /**
     * Something was said since the Agent's last Dream (or ever, before its
     * first), and that Dream began at least `every` ago.
     */
    readonly isDue: (agentId: AgentId, every: Duration.Duration) => Effect.Effect<boolean>;
  }
>()("@caw/plugin-dream/Dreamer") {
  static readonly layer = Layer.effect(
    Dreamer,
    Effect.gen(function* () {
      const caw = yield* Caw;
      const plugin = yield* PluginContext;
      const dreaming = yield* Ref.make<ReadonlySet<AgentId>>(new Set());

      /** Takes the Agent's lock; `false` when a Dream already holds it. */
      const claim = (agentId: AgentId) =>
        Ref.modify(dreaming, (all): [boolean, ReadonlySet<AgentId>] =>
          all.has(agentId) ? [false, all] : [true, new Set([...all, agentId])],
        );

      const release = (agentId: AgentId) =>
        Ref.update(dreaming, (all) => new Set([...all].filter((id) => id !== agentId)));

      const status = Effect.fn("Dreamer.status")(function* (agentId: AgentId) {
        return {
          lastActivityAt: yield* plugin.get(activityKey(agentId), Time),
          lastDreamAt: yield* plugin.get(dreamKey(agentId), Time),
          dreaming: (yield* Ref.get(dreaming)).has(agentId),
        };
      });

      /** Stores the start time, so what is said during the Dream makes the next one due. */
      const dreamOnce = Effect.fn("Dreamer.dreamOnce")(function* (agentId: AgentId) {
        const startedAt = yield* DateTime.now;
        const since = yield* plugin.get(dreamKey(agentId), Time);
        const summary = yield* caw.runBackgroundTurn(agentId, dreamPrompt(since));

        yield* plugin.set(dreamKey(agentId), Time, startedAt);

        return summary;
      });

      const dream = Effect.fn("Dreamer.dream")(function* (agentId: AgentId) {
        yield* Effect.annotateCurrentSpan({ agentId });

        const dreamIfClaimed = (
          claimed: boolean,
        ): Effect.Effect<string, AlreadyDreaming | HarnessError | AgentNotFound> =>
          claimed ? dreamOnce(agentId) : Effect.fail(new AlreadyDreaming({ agentId }));

        return yield* Effect.acquireUseRelease(claim(agentId), dreamIfClaimed, (claimed) =>
          claimed ? release(agentId) : Effect.void,
        ).pipe(Effect.annotateLogs({ agentId }));
      });

      const isDue = Effect.fn("Dreamer.isDue")(function* (
        agentId: AgentId,
        every: Duration.Duration,
      ) {
        const { lastActivityAt, lastDreamAt } = yield* status(agentId);
        const now = yield* DateTime.now;

        return Option.match(lastActivityAt, {
          onNone: () => false,
          onSome: (activity) =>
            Option.match(lastDreamAt, {
              onNone: () => true,
              onSome: (dreamt) =>
                DateTime.isGreaterThan(activity, dreamt) &&
                DateTime.isGreaterThanOrEqualTo(now, DateTime.addDuration(dreamt, every)),
            }),
        });
      });

      return {
        noteActivity: (agentId) =>
          Effect.flatMap(DateTime.now, (now) => plugin.set(activityKey(agentId), Time, now)),
        dream,
        status,
        isDue,
      };
    }),
  );
}
