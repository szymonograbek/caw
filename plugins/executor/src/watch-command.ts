import { Array, Console, DateTime, Effect, FileSystem, Option, Path, Result, Schema } from "effect";
import { Argument, Command, Flag } from "effect/cli";
import { CurrentCliContext, fromCommand } from "@gloaming/caw-plugin-sdk/cli-command";
import type { LoggedEvent } from "@gloaming/caw-plugin-sdk/event-log";
import { EventName, eventType } from "@gloaming/caw-plugin-sdk/event-log";
import { CliCommandError, PluginContext } from "@gloaming/caw-plugin-sdk/plugin";
import type { Watch } from "./watch.ts";
import { EverySeconds, nextRunAt } from "./watch.ts";
import { renderTemplate, templates } from "./watch-template.ts";
import type { WatchRun } from "./watch-runner.ts";
import { WatchRunner } from "./watch-runner.ts";

const usageError = (message: string) => new CliCommandError({ message });

const encodeJson = Schema.encodeSync(Schema.fromJsonString(Schema.Json));

/** `key=value` pairs from repeated `--param`. */
const parseParams = (pairs: ReadonlyArray<string>) =>
  Effect.forEach(pairs, (pair) => {
    const split = pair.indexOf("=");

    return split <= 0
      ? Effect.fail(usageError(`Expected --param key=value, got: ${pair}`))
      : Effect.succeed([pair.slice(0, split), pair.slice(split + 1)] as const);
  }).pipe(Effect.map((entries) => Object.fromEntries(entries)));

const templateNames = templates.map((template) => template.name).join(", ");

const describeWatch =
  (source: PluginContext["Service"]["name"]) =>
  (watch: Watch): string => {
    const lastRun = Option.match(watch.lastRunAt, {
      onNone: () => "never ran",
      onSome: (at) => `last run ${DateTime.formatIso(at)}`,
    });

    const error = Option.match(watch.lastError, {
      onNone: () => "",
      onSome: (message) => `\n    last run failed: ${message}`,
    });

    return `${watch.name}  publishes ${eventType(source, watch.name)}  every ${watch.everySeconds}s  ${lastRun}  next ${DateTime.formatIso(nextRunAt(watch))}${error}`;
  };

const describeEvent = (event: LoggedEvent): string =>
  `#${event.seq} ${event.type} ${encodeJson(event.data)}`;

const describeRun = (run: WatchRun): string => {
  const published =
    run.published.length === 0
      ? "Published no Events."
      : [`Published ${run.published.length} Events:`, ...run.published.map(describeEvent)].join(
          "\n",
        );

  return run.alreadyLogged === 0
    ? published
    : `${published}\n${run.alreadyLogged} more were already logged.`;
};

/** `caw executor watch add | list | remove | run`. */
export const executorCommand = Effect.gen(function* () {
  const plugin = yield* PluginContext;
  const runner = yield* WatchRunner;
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  /** The program in `file`, a path relative to where `caw` ran. */
  const readProgram = (file: string) =>
    Effect.gen(function* () {
      const context = yield* CurrentCliContext;

      return yield* fs
        .readFileString(path.resolve(context.cwd, file))
        .pipe(
          Effect.mapError((error) => usageError(`Cannot read --program ${file}: ${error.message}`)),
        );
    });

  const templateProgram = (name: string, pairs: ReadonlyArray<string>) =>
    Effect.gen(function* () {
      const template = yield* Effect.fromOption(
        Array.findFirst(templates, (candidate) => candidate.name === name),
      ).pipe(
        Effect.mapError(() => usageError(`No template ${name}. Templates: ${templateNames}.`)),
      );

      const params = yield* parseParams(pairs);

      return yield* Result.match(renderTemplate(template, params), {
        onFailure: (message) => Effect.fail(usageError(message)),
        onSuccess: Effect.succeed,
      });
    });

  const nameArgument = Argument.String("name").pipe(
    Argument.withSchema(EventName),
    Argument.withDescription("The Watch's name, also the name of its Events: a-z, 0-9 and _"),
  );

  const add = Command.make(
    "add",
    {
      name: nameArgument,
      template: Flag.String("template").pipe(
        Flag.optional,
        Flag.withDescription(`A program that ships with Caw: ${templateNames}`),
      ),
      param: Flag.String("param").pipe(
        Flag.atLeast(0),
        Flag.withDescription("A template's param, as key=value; repeat for each"),
      ),
      program: Flag.String("program").pipe(
        Flag.optional,
        Flag.withDescription("A file holding your own Executor program"),
      ),
      every: Flag.Int("every").pipe(
        Flag.withSchema(EverySeconds),
        Flag.withDefault(EverySeconds.make(60)),
        Flag.withDescription("Seconds between runs, at least 10 (default 60)"),
      ),
    },
    (input) =>
      Effect.gen(function* () {
        const program = yield* Option.match(input.template, {
          onSome: (template) =>
            Option.isSome(input.program)
              ? Effect.fail(usageError("Pass --template or --program, not both."))
              : templateProgram(template, input.param),
          onNone: () =>
            Option.match(input.program, {
              onSome: readProgram,
              onNone: () => Effect.fail(usageError("Pass --template <name> or --program <file>.")),
            }),
        });

        const watch = yield* runner
          .add({ name: input.name, program, everySeconds: input.every })
          .pipe(
            Effect.catchTag("WatchExists", ({ watch: name }) =>
              Effect.fail(usageError(`A Watch named ${name} exists; remove it first.`)),
            ),
          );

        yield* Console.log(
          `Added Watch ${watch.name}; it publishes ${eventType(plugin.name, watch.name)} and runs every ${watch.everySeconds}s, starting now.`,
        );
      }),
  ).pipe(Command.withDescription("Run an Executor program on a schedule and publish its Events"));

  const list = Command.make("list", {}, () =>
    Effect.gen(function* () {
      const watches = yield* runner.list;

      yield* Console.log(
        watches.length === 0 ? "No Watches." : watches.map(describeWatch(plugin.name)).join("\n"),
      );
    }),
  ).pipe(Command.withDescription("List Watches with their Event types and last runs"));

  const remove = Command.make("remove", { name: nameArgument }, ({ name }) =>
    Effect.gen(function* () {
      const removed = yield* runner.remove(name);

      yield* removed
        ? Console.log(`Removed Watch ${name}.`)
        : Effect.fail(usageError(`No Watch ${name}.`));
    }),
  ).pipe(Command.withDescription("Remove a Watch; its logged Events stay"));

  const run = Command.make("run", { name: nameArgument }, ({ name }) =>
    runner.run(name).pipe(
      Effect.flatMap((result) => Console.log(describeRun(result))),
      Effect.catchTags({
        WatchNotFound: () => Effect.fail(usageError(`No Watch ${name}.`)),
        ExecutorError: ({ message }) => Effect.fail(usageError(`The run failed: ${message}`)),
        InvalidWatchOutput: ({ message }) => Effect.fail(usageError(`The run failed: ${message}`)),
      }),
    ),
  ).pipe(Command.withDescription("Run a Watch now, publish what it finds and print the Events"));

  const watch = Command.make("watch").pipe(
    Command.withDescription("Manage Watches: Executor programs that publish Events"),
    Command.withSubcommands([add, list, remove, run]),
  );

  return fromCommand(
    Command.make("executor").pipe(
      Command.withDescription("Publish Events from Executor apps"),
      Command.withSubcommands([watch]),
    ),
    "Publish Events from Executor programs run on a schedule (Watches)",
  );
});
