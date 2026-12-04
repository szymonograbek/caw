import {
  Cause,
  Context,
  DateTime,
  Duration,
  Effect,
  Layer,
  Option,
  Queue,
  Schema,
  Semaphore,
} from "effect";
import type { EventName, LoggedEvent } from "@gloaming/caw-plugin-sdk/event-log";
import { PluginContext } from "@gloaming/caw-plugin-sdk/plugin";
import { Executor } from "./executor.ts";
import type { ExecutorError } from "./executor-output.ts";
import type { Watch } from "./watch.ts";
import { dueWatches, runnableProgram, soonestRun, WatchOutput } from "./watch.ts";
import type { NewWatch, WatchExists } from "./watch-store.ts";
import { WatchStore } from "./watch-store.ts";

class WatchNotFound extends Schema.TaggedError<WatchNotFound, { readonly brand: unique symbol }>()(
  "WatchNotFound",
  { watch: Schema.String },
) {}

/** A program that returned something other than `{ events, state }`. */
class InvalidWatchOutput extends Schema.TaggedError<
  InvalidWatchOutput,
  { readonly brand: unique symbol }
>()("InvalidWatchOutput", { message: Schema.String }) {}

/** What one run of a Watch did. */
export interface WatchRun {
  /** The Events this run logged. */
  readonly published: ReadonlyArray<LoggedEvent>;
  /** Events the program returned whose key was already logged. */
  readonly alreadyLogged: number;
}

export type WatchRunError = WatchNotFound | ExecutorError | InvalidWatchOutput;

const decodeOutput = (value: Schema.Json) =>
  Schema.decodeUnknownEffect(WatchOutput)(value).pipe(
    Effect.mapError(
      (error) =>
        new InvalidWatchOutput({
          message: `The program must return { events: [{ key, data }], state }: ${error.message}`,
        }),
    ),
  );

/**
 * Owns Watches and the fiber that runs them when due. The fiber lives in the
 * Plugin's scope and sleeps until the soonest run or until Watches change.
 * One run happens at a time, so a run started from the CLI never overlaps a
 * scheduled run of the same Watch.
 */
export class WatchRunner extends Context.Service<
  WatchRunner,
  {
    readonly add: (watch: NewWatch) => Effect.Effect<Watch, WatchExists>;
    readonly list: Effect.Effect<ReadonlyArray<Watch>>;
    /** Whether a Watch with that name existed. */
    readonly remove: (name: EventName) => Effect.Effect<boolean>;
    /**
     * Runs the Watch now: publishes the Events its program returns, then saves
     * the state it returned. A failed run publishes nothing and keeps the state.
     */
    readonly run: (name: EventName) => Effect.Effect<WatchRun, WatchRunError>;
  }
>()("@caw/plugin-executor/WatchRunner") {
  static readonly layer = Layer.effect(
    WatchRunner,
    Effect.gen(function* () {
      const plugin = yield* PluginContext;
      const executor = yield* Executor;
      const store = yield* WatchStore;
      const oneRunAtATime = yield* Semaphore.make(1);
      const changed = yield* Queue.sliding<void>(1);
      const signalChange = Queue.offer(changed, undefined);

      /**
       * Records a failed or crashed run as the Watch's last run, so the
       * Watch waits its interval before the next try.
       */
      const recordFailure =
        (watch: Watch, at: DateTime.Utc) =>
        (cause: Cause.Cause<ExecutorError | InvalidWatchOutput>) => {
          if (Cause.hasInterruptsOnly(cause)) {
            return Effect.void;
          }

          const message = Option.match(Cause.findErrorOption(cause), {
            onSome: (error) => error.message,
            onNone: () => "The run crashed; see the log",
          });

          return Effect.logError("A Watch run failed", cause).pipe(
            Effect.andThen(store.recordFailure(watch.name, message, at)),
          );
        };

      const runWatch = Effect.fn("WatchRunner.runWatch")(function* (watch: Watch) {
        const at = yield* DateTime.now;

        return yield* publishRun(watch, at).pipe(Effect.tapCause(recordFailure(watch, at)));
      });

      const publishRun = Effect.fn("WatchRunner.publishRun")(function* (
        watch: Watch,
        at: DateTime.Utc,
      ) {
        const output = yield* executor
          .execute(runnableProgram(watch))
          .pipe(Effect.flatMap(decodeOutput));

        yield* Effect.forEach(output.warnings, (warning) => Effect.logWarning(warning), {
          discard: true,
        });

        // Publish before saving the state: a crash in between repeats the
        // run, and the keys make its Events no-ops.
        const logged = yield* Effect.forEach(output.events, ({ key, data }) =>
          plugin.publishEvent(watch.name, data, { key }),
        );

        yield* store.recordSuccess(watch.name, output.state, at);

        const published = logged.flatMap(Option.toArray);

        return { published, alreadyLogged: logged.length - published.length };
      });

      const run = Effect.fn("WatchRunner.run")((name: EventName) =>
        oneRunAtATime
          .withPermits(1)(
            Effect.gen(function* () {
              const watch = yield* Effect.flatMap(store.get(name), (found) =>
                Effect.fromOption(found).pipe(
                  Effect.mapError(() => new WatchNotFound({ watch: name })),
                ),
              );

              return yield* runWatch(watch);
            }),
          )
          .pipe(Effect.annotateLogs({ watch: name })),
      );

      /**
       * `runWatch` logs and records every failure and crash, so one broken
       * Watch never stops the others.
       */
      const runDue = (watch: Watch) =>
        run(watch.name).pipe(
          Effect.catchCause((cause) => {
            if (Cause.hasInterruptsOnly(cause)) {
              return Effect.interrupt;
            }

            return Effect.void;
          }),
          Effect.annotateLogs({ watch: watch.name }),
        );

      const untilNextChange = Effect.gen(function* () {
        const due = dueWatches(yield* store.list, yield* DateTime.now);

        yield* Effect.forEach(due, runDue, { discard: true });

        const soonest = soonestRun(yield* store.list);
        const now = yield* DateTime.now;

        yield* Option.match(soonest, {
          onNone: () => Queue.take(changed),
          onSome: (at) =>
            Effect.raceFirst(
              Effect.sleep(Duration.max(DateTime.distance(now, at), Duration.zero)),
              Queue.take(changed),
            ),
        });
      });

      yield* Effect.forkScoped(Effect.forever(untilNextChange));

      return {
        add: (watch) => store.add(watch).pipe(Effect.tap(signalChange)),
        list: store.list,
        remove: (name) => store.remove(name).pipe(Effect.tap(signalChange)),
        run,
      };
    }),
  );
}
