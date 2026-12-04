import { SqliteClient } from "@effect/sql-sqlite-bun";
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { TestClock } from "effect/testing";
import {
  answering,
  eventually,
  failing,
  firings,
  makeCore,
  outside,
  publish,
  room,
  settle,
  startPlugin,
} from "./testing/triggers-plugin-fixture.ts";

const sqlite = SqliteClient.layer({ filename: ":memory:" });

const email = { account: "me@example.com", from: "ada@example.com", subject: "Review my PR" };

const idOf = (added: string) => added.match(/trg_[a-z0-9]{10}/)?.[0] ?? "";

describe("matching", () => {
  it.effect("delivers a matching Event once, with the prompt, the reason and the Event", () =>
    Effect.gen(function* () {
      const core = yield* makeCore;
      const plugin = yield* startPlugin(core);

      core.answer = answering(true, "The email asks for a code review.");

      const added = yield* plugin.run([
        "add",
        "--on",
        "executor.email_received",
        "--where",
        "account=me@example.com",
        "--if",
        "it is about coding",
        "Prioritize this email.",
      ]);

      const id = idOf(added);

      yield* publish(core, "executor.email_received", email);
      yield* eventually(Effect.sync(() => core.deliveries.length === 1));
      yield* settle;

      expect(added).toContain(
        `Added Trigger ${id} on executor.email_received for Conversation room-1.`,
      );
      expect(core.deliveries).toEqual([
        {
          conversationId: room,
          text: [
            "Prioritize this email.",
            "",
            `Trigger ${id} fired on executor.email_received (Event 1).`,
            "Why it matched: The email asks for a code review.",
            "",
            '<event type="executor.email_received" seq="1" at="1970-01-01T00:00:00.000Z">',
            '{"account":"me@example.com","from":"ada@example.com","subject":"Review my PR"}',
            "</event>",
          ].join("\n"),
        },
      ]);
      expect(core.questions).toHaveLength(1);
      expect(core.questions[0]).toContain("Condition: it is about coding");
      expect(core.questions[0]).toContain('"subject":"Review my PR"');
      expect(yield* firings).toEqual([
        {
          trigger_id: id,
          event_seq: 1,
          status: "delivered",
          reason: "The email asks for a code review.",
        },
      ]);
    }).pipe(Effect.provide(sqlite)),
  );

  it.effect("writes nothing and asks nothing for an Event a filter misses", () =>
    Effect.gen(function* () {
      const core = yield* makeCore;
      const plugin = yield* startPlugin(core);

      yield* plugin.run([
        "add",
        "--on",
        "executor.email_received",
        "--where",
        "account=work@example.com",
        "--if",
        "it is about coding",
        "Prioritize this email.",
      ]);
      yield* publish(core, "executor.email_received", email);
      yield* publish(core, "custom.other", email);
      yield* settle;

      expect(core.deliveries).toEqual([]);
      expect(core.questions).toEqual([]);
      expect(yield* firings).toEqual([]);
    }).pipe(Effect.provide(sqlite)),
  );

  it.effect("records a condition that does not hold as skipped, with its reason", () =>
    Effect.gen(function* () {
      const core = yield* makeCore;
      const plugin = yield* startPlugin(core);

      core.answer = answering(false, "The email is a newsletter.");
      yield* plugin.run(["add", "--on", "custom.mail", "--if", "it is about coding", "Look."]);
      yield* publish(core, "custom.mail", email);
      yield* eventually(Effect.map(firings, (rows) => rows.length === 1));

      expect(core.deliveries).toEqual([]);
      expect(yield* firings).toMatchObject([
        { event_seq: 1, status: "skipped", reason: "The email is a newsletter." },
      ]);
    }).pipe(Effect.provide(sqlite)),
  );

  it.effect("skips firings over the hourly limit, and fires again an hour later", () =>
    Effect.gen(function* () {
      const core = yield* makeCore;
      const plugin = yield* startPlugin(core);

      yield* plugin.run(["add", "--on", "custom.ping", "--max-per-hour", "2", "Pong."]);
      yield* publish(core, "custom.ping", {});
      yield* publish(core, "custom.ping", {});
      yield* publish(core, "custom.ping", {});
      yield* eventually(Effect.map(firings, (rows) => rows.length === 3));
      const listed = yield* plugin.run(["list"]);
      yield* TestClock.adjust("61 minutes");
      yield* publish(core, "custom.ping", {});
      yield* eventually(Effect.sync(() => core.deliveries.length === 3));

      expect(yield* firings).toMatchObject([
        { event_seq: 1, status: "delivered" },
        { event_seq: 2, status: "delivered" },
        { event_seq: 3, status: "skipped", reason: "over its limit of 2 firings an hour" },
        { event_seq: 4, status: "delivered" },
      ]);
      expect(listed).toContain("max 2/hour");
      expect(listed).toContain(
        "last delivered 1970-01-01T00:00:00.000Z, 2 fired in the last 24 hours",
      );
    }).pipe(Effect.provide(sqlite)),
  );

  it.effect("records a condition the model cannot answer after its retries as skipped", () =>
    Effect.gen(function* () {
      const core = yield* makeCore;
      const plugin = yield* startPlugin(core);

      core.answer = failing;
      yield* plugin.run(["add", "--on", "custom.mail", "--if", "it is about coding", "Look."]);
      yield* publish(core, "custom.mail", email);

      for (let attempt = 0; attempt < 6; attempt++) {
        yield* settle;
        yield* TestClock.adjust("1 minute");
      }

      yield* eventually(Effect.map(firings, (rows) => rows.length === 1));

      expect(core.questions).toHaveLength(4);
      expect(core.deliveries).toEqual([]);
      expect(yield* firings).toMatchObject([
        { event_seq: 1, status: "skipped", reason: "condition check failed" },
      ]);
    }).pipe(Effect.provide(sqlite)),
  );

  it.effect("ignores Events logged before the Trigger was added", () =>
    Effect.gen(function* () {
      const core = yield* makeCore;
      const plugin = yield* startPlugin(core);

      yield* publish(core, "custom.ping", {});
      yield* TestClock.adjust("1 second");
      yield* plugin.run(["add", "--on", "custom.ping", "Pong."]);
      yield* settle;

      expect(core.deliveries).toEqual([]);
    }).pipe(Effect.provide(sqlite)),
  );

  it.effect("removes a Trigger whose Conversation is gone when it fires", () =>
    Effect.gen(function* () {
      const core = yield* makeCore;
      const plugin = yield* startPlugin(core);

      yield* plugin.run(["add", "--on", "custom.ping", "Pong."]);
      core.conversations.delete(room);
      yield* publish(core, "custom.ping", {});
      yield* eventually(Effect.map(plugin.run(["list"]), (text) => text === "No Triggers."));

      expect(core.deliveries).toEqual([]);
      expect(yield* firings).toEqual([]);
    }).pipe(Effect.provide(sqlite)),
  );
});

describe("durability", () => {
  it.effect("starts a new install at the newest Event", () =>
    Effect.gen(function* () {
      const core = yield* makeCore;

      yield* publish(core, "custom.ping", {});
      yield* publish(core, "custom.ping", {});
      yield* startPlugin(core);

      expect(core.kv.get("cursor")).toBe("2");
    }).pipe(Effect.provide(sqlite)),
  );

  it.effect("handles Events logged while it was stopped once it starts again", () =>
    Effect.gen(function* () {
      const core = yield* makeCore;
      const first = yield* startPlugin(core);

      yield* first.run(["add", "--on", "custom.ping", "Pong."]);
      yield* first.stop;
      yield* publish(core, "custom.ping", {});
      yield* startPlugin(core);
      yield* eventually(Effect.sync(() => core.deliveries.length === 1));
    }).pipe(Effect.provide(sqlite)),
  );

  it.effect("delivers a firing left pending by a crash when it starts again", () =>
    Effect.gen(function* () {
      const core = yield* makeCore;
      const first = yield* startPlugin(core);

      core.delivering = false;
      core.answer = answering(true, "Coding.");
      yield* first.run(["add", "--on", "custom.mail", "--if", "about coding", "Look."]);
      yield* publish(core, "custom.mail", email);
      yield* eventually(Effect.map(firings, (rows) => rows.length === 1));
      const beforeCrash = yield* firings;
      yield* first.stop;

      core.delivering = true;
      yield* startPlugin(core);
      yield* eventually(Effect.sync(() => core.deliveries.length === 1));
      yield* settle;

      expect(beforeCrash).toMatchObject([{ status: "pending", reason: "Coding." }]);
      expect(core.deliveries).toHaveLength(1);
      expect(core.deliveries[0]?.text).toContain("Why it matched: Coding.");
      expect(core.questions).toHaveLength(1);
      expect(yield* firings).toMatchObject([{ status: "delivered", reason: "Coding." }]);
    }).pipe(Effect.provide(sqlite)),
  );

  it.effect("does not deliver again an Event it reads again after a crash", () =>
    Effect.gen(function* () {
      const core = yield* makeCore;
      const first = yield* startPlugin(core);

      yield* first.run(["add", "--on", "custom.ping", "Pong."]);
      yield* publish(core, "custom.ping", {});
      yield* eventually(Effect.sync(() => core.deliveries.length === 1));
      yield* first.stop;

      // As if it crashed before saving the cursor past the Event.
      core.kv.set("cursor", "0");
      yield* startPlugin(core);
      yield* settle;

      expect(core.deliveries).toHaveLength(1);
    }).pipe(Effect.provide(sqlite)),
  );
});

describe("caw trigger", () => {
  it.effect("check judges a logged Event and delivers and records nothing", () =>
    Effect.gen(function* () {
      const core = yield* makeCore;
      const plugin = yield* startPlugin(core);

      yield* publish(core, "custom.mail", email);
      yield* publish(core, "custom.mail", { ...email, account: "work@example.com" });
      yield* publish(core, "custom.other", email);
      yield* TestClock.adjust("1 second");

      const id = idOf(
        yield* plugin.run([
          "add",
          "--on",
          "custom.mail",
          "--where",
          "account=me@example.com",
          "--if",
          "about coding",
          "Look.",
        ]),
      );

      core.answer = answering(true, "It is a code review.");
      const matched = yield* plugin.run(["check", id, "1"]);
      const missed = yield* plugin.run(["check", id, "2"]);
      const other = yield* plugin.run(["check", id, "3"]);
      core.answer = answering(false, "It is a newsletter.");
      const unmet = yield* plugin.run(["check", id, "1"]);
      const absent = yield* Effect.flip(plugin.run(["check", id, "9"]));
      yield* settle;

      expect(matched).toBe(`Event 1 matches Trigger ${id}: It is a code review.`);
      expect(missed).toBe(
        `Event 2 does not match Trigger ${id}: --where account=me@example.com does not hold.`,
      );
      expect(other).toBe(`Event 3 is not of the type Trigger ${id} reacts to.`);
      expect(unmet).toBe(`Event 1 does not match Trigger ${id}: It is a newsletter.`);
      expect(absent.message).toBe("No Event 9 in the log; see `caw event list`.");
      expect(core.deliveries).toEqual([]);
      expect(yield* firings).toEqual([]);
    }).pipe(Effect.provide(sqlite)),
  );

  it.effect("warns when no Event of the type is logged yet, and removes by id", () =>
    Effect.gen(function* () {
      const core = yield* makeCore;
      const plugin = yield* startPlugin(core);

      yield* publish(core, "custom.ping", {});
      const known = yield* plugin.run(["add", "--on", "custom.ping", "Pong."]);
      const unknown = yield* plugin.run(["add", "--on", "executor.email_received", "Read."]);
      const removed = yield* plugin.run(["remove", idOf(unknown)]);
      const again = yield* Effect.flip(plugin.run(["remove", idOf(unknown)]));
      const listed = yield* plugin.run(["list", "--conversation", room]);

      expect(known).not.toContain("not in the log");
      expect(unknown).toContain("No executor.email_received Event is in the log yet.");
      expect(removed).toBe(`Removed Trigger ${idOf(unknown)}.`);
      expect(again.message).toBe(`No Trigger ${idOf(unknown)}.`);
      expect(listed).toContain(`${idOf(known)}  on custom.ping  max 10/hour  conversation room-1`);
      expect(listed).not.toContain("executor");
    }).pipe(Effect.provide(sqlite)),
  );

  it.effect("rejects a Trigger it cannot add, with the reason", () =>
    Effect.gen(function* () {
      const core = yield* makeCore;
      const plugin = yield* startPlugin(core);

      const messages = yield* Effect.forEach(
        [
          { args: ["add", "--on", "custom.ping", "--where", "account", "x"], context: undefined },
          { args: ["add", "--on", "custom.ping", "--where", "a b=c", "x"], context: undefined },
          { args: ["add", "--on", "custom.ping", "x"], context: outside },
          {
            args: ["add", "--on", "custom.ping", "--conversation", "nope", "x"],
            context: undefined,
          },
        ],
        ({ args, context }) =>
          Effect.flip(plugin.run(args, context)).pipe(Effect.map((error) => error.message)),
      );

      expect(messages).toEqual([
        "--where account needs <path>=<value> or <path>~<text>.",
        '--where a b=c: "a b" is not a dotted path such as from or to.0.',
        "Pass --conversation <id>; there is no CAW_CONVERSATION_ID here.",
        "No Conversation nope.",
      ]);
    }).pipe(Effect.provide(sqlite)),
  );
});
