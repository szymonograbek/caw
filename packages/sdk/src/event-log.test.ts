import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import { EventName, EventSource, EventType, eventType, eventTypeParts } from "./event-log.ts";

const isEventType = Schema.is(EventType);

describe("EventType", () => {
  it.prop(
    "splits back into the source and name it was printed from",
    { source: EventSource, name: EventName },
    ({ source, name }) => {
      const parts = eventTypeParts(eventType(source, name));

      return isEventType(`${source}.${name}`) && parts.source === source && parts.name === name;
    },
    { arbitrary: { seed: 7 } },
  );

  it.prop(
    "prints back to the type it was split from",
    { type: EventType },
    ({ type }) => {
      const { source, name } = eventTypeParts(type);

      return eventType(source, name) === type;
    },
    { arbitrary: { seed: 7 } },
  );

  it("refuses text that is not <source>.<name>", () => {
    for (const text of ["", "core", "core.", ".ping", "Core.ping", "core.ping.more", "a.b-c"]) {
      expect(isEventType(text)).toBe(false);
    }
  });
});
