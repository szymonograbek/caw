import { fromCommand } from "@gloaming/caw-plugin-sdk/cli-command";
import type { EventKind, EventSource, LoggedEvent } from "@gloaming/caw-plugin-sdk/event-log";
import { EventName, EventType, eventType } from "@gloaming/caw-plugin-sdk/event-log";
import { Console, DateTime, Effect, Option, Schema } from "effect";
import { Argument, Command, Flag } from "effect/cli";
import { coreEventKinds } from "../events/core-event-kinds.ts";
import { EventLog } from "../events/event-log.ts";
import { Registration, Registry } from "../plugins/registry.ts";

const JsonText = Schema.fromJsonString(Schema.Json);
const encodeJson = Schema.encodeSync(JsonText);

/** Every kind one source logs. */
interface SourceKinds {
  readonly source: EventSource;
  readonly kinds: ReadonlyArray<EventKind>;
}

const describeKind = (source: EventSource, kind: EventKind): ReadonlyArray<string> => {
  const width = Math.max(0, ...kind.fields.map((field) => field.path.length));

  return [
    `${eventType(source, kind.name)}  ${kind.summary}`,
    ...kind.fields.map((field) => `  ${field.path.padEnd(width)}  ${field.summary}`),
  ];
};

/** What `caw event kinds` prints: each source's kinds with their fields, then `custom.*`. */
const renderKinds = (sources: ReadonlyArray<SourceKinds>): string =>
  [
    ...sources.flatMap(({ source, kinds }) =>
      kinds.map((kind) => describeKind(source, kind).join("\n")),
    ),
    "custom.*  Logged by `caw event emit <name>`; the data is whatever the emitter sent",
  ].join("\n\n");

/** One line of `caw event list`: seq, type, time and the data as compact JSON. */
const renderEvent = (event: LoggedEvent): string =>
  `${event.seq}  ${event.type}  ${DateTime.formatIso(event.at)}  ${encodeJson(event.data)}`;

/** Core's `caw event kinds | list | emit`: what the Event log holds and can hold. */
export const eventCommand = Effect.gen(function* () {
  const eventLog = yield* EventLog;
  const registry = yield* Registry;

  const kinds = Command.make("kinds", {}, () =>
    Effect.gen(function* () {
      const registered = (yield* registry.all).flatMap((entry) =>
        Registration.$is("EventKinds")(entry) ? [{ source: entry.plugin, kinds: entry.kinds }] : [],
      );

      yield* Console.log(renderKinds([{ source: "core", kinds: coreEventKinds }, ...registered]));
    }),
  ).pipe(Command.withDescription("List the kinds of Event each enabled source logs"));

  const list = Command.make(
    "list",
    {
      type: Flag.String("type").pipe(
        Flag.withSchema(EventType),
        Flag.optional,
        Flag.withDescription("Only Events of this type, e.g. core.turn_ended"),
      ),
      limit: Flag.Int("limit").pipe(
        Flag.withSchema(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 100 }))),
        Flag.withDefault(20),
        Flag.withDescription("How many Events to show, newest first (at most 100)"),
      ),
    },
    ({ type, limit }) =>
      Effect.gen(function* () {
        const events = yield* eventLog.newest({ type, limit });

        yield* Console.log(
          events.length === 0 ? "No Events logged." : events.map(renderEvent).join("\n"),
        );
      }),
  ).pipe(Command.withDescription("Show recent Events, newest first"));

  const emit = Command.make(
    "emit",
    {
      name: Argument.String("name").pipe(Argument.withSchema(EventName)),
      data: Flag.String("data").pipe(
        Flag.withSchema(JsonText),
        Flag.withDefault({}),
        Flag.withDescription("The Event's data as JSON (default {})"),
      ),
      key: Flag.String("key").pipe(
        Flag.withSchema(Schema.NonEmptyString),
        Flag.optional,
        Flag.withDescription("Logs the Event only if no custom.<name> Event has this key"),
      ),
    },
    ({ name, data, key }) =>
      Effect.gen(function* () {
        const type = eventType("custom", name);

        const logged = yield* eventLog.publish(
          type,
          data,
          Option.match(key, { onNone: () => ({}), onSome: (value) => ({ key: value }) }),
        );

        yield* Console.log(
          Option.match(logged, {
            onNone: () => `${type} with key ${Option.getOrElse(key, () => "")} is already logged.`,
            onSome: (event) => `Logged ${type} as Event ${event.seq}.`,
          }),
        );
      }),
  ).pipe(Command.withDescription("Log a custom.<name> Event, e.g. from a script"));

  return fromCommand(
    Command.make("event").pipe(
      Command.withDescription("List Event kinds, show recent Events, or log a custom one"),
      Command.withSubcommands([kinds, list, emit]),
    ),
    "List Event kinds, show recent Events, or log a custom one",
  );
});
