import { SqliteClient } from "@effect/sql-sqlite-bun";
import { describe, expect, it } from "@effect/vitest";
import { Deferred, Effect } from "effect";
import {
  answering,
  asOtherAgent,
  eventually,
  failingTurn,
  firings,
  inBackground,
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

const addQuiet = ["add", "--on", "custom.mail", "--background", "Triage this email."];

describe("background Triggers", () => {
  it.effect("run each firing as a Background Turn that posts nothing by itself", () =>
    Effect.gen(function* () {
      const core = yield* makeCore;
      const plugin = yield* startPlugin(core);

      core.answer = answering(true, "It asks for a review.");

      const id = idOf(
        yield* plugin.run([
          "add",
          "--on",
          "custom.mail",
          "--if",
          "it needs an answer",
          "--background",
          "Triage this email.",
        ]),
      );

      yield* publish(core, "custom.mail", email);
      yield* eventually(Effect.map(firings, (rows) => rows[0]?.status === "delivered"));
      const listed = yield* plugin.run(["list"]);

      expect(core.backgroundPrompts).toEqual([
        [
          "Triage this email.",
          "",
          `Trigger ${id} fired on custom.mail (Event 1).`,
          "Why it matched: It asks for a review.",
          "",
          '<event type="custom.mail" seq="1" at="1970-01-01T00:00:00.000Z">',
          '{"account":"me@example.com","from":"ada@example.com","subject":"Review my PR"}',
          "</event>",
          "",
          `This is quiet background work: nobody sees what you write here. When the person needs to know something, run \`caw trigger tell ${id}:1 "<message>"\`, which delivers the message to the chat where they agreed this Trigger, so they can reply to it. Otherwise finish without it.`,
        ].join("\n"),
      ]);
      expect(core.deliveries).toEqual([]);
      expect(yield* firings).toMatchObject([
        { event_seq: 1, status: "delivered", reason: "It asks for a review." },
      ]);
      expect(listed).toContain("max 10/hour  background  conversation room-1");
      expect(listed).toContain("1 fired in the last 24 hours");
    }).pipe(Effect.provide(sqlite)),
  );

  it.effect("tell, during the Turn, delivers each message to the Trigger's Conversation", () =>
    Effect.gen(function* () {
      const core = yield* makeCore;
      const plugin = yield* startPlugin(core);
      const id = idOf(yield* plugin.run(addQuiet));
      const replies: Array<string> = [];

      core.work = () =>
        Effect.forEach(["Ada needs a review today.", "She also asked for a call."], (message) =>
          plugin.run(["tell", `${id}:1`, message], inBackground).pipe(
            Effect.tap((reply) => Effect.sync(() => replies.push(reply))),
            Effect.orDie,
          ),
        ).pipe(Effect.as("Told them."));

      yield* publish(core, "custom.mail", email);
      yield* eventually(Effect.map(firings, (rows) => rows[0]?.status === "delivered"));

      const told = (message: string) =>
        [
          `Your background work on Trigger ${id} (custom.mail, Event 1) found something the person should know. Pass it on to them:`,
          "",
          message,
          "",
          '<event type="custom.mail" seq="1" at="1970-01-01T00:00:00.000Z">',
          '{"account":"me@example.com","from":"ada@example.com","subject":"Review my PR"}',
          "</event>",
        ].join("\n");

      expect(core.deliveries).toEqual([
        { conversationId: room, text: told("Ada needs a review today.") },
        { conversationId: room, text: told("She also asked for a call.") },
      ]);
      expect(replies).toEqual([
        "Passed on to the person in the Trigger's Conversation.",
        "Passed on to the person in the Trigger's Conversation.",
      ]);
    }).pipe(Effect.provide(sqlite)),
  );

  it.effect("tell refuses another Agent, an unknown, a chat or a finished firing", () =>
    Effect.gen(function* () {
      const core = yield* makeCore;
      const plugin = yield* startPlugin(core);
      const quiet = idOf(yield* plugin.run(addQuiet));
      const chat = idOf(yield* plugin.run(["add", "--on", "custom.mail", "Read this email."]));
      const during: Array<string> = [];

      const refusal = (args: ReadonlyArray<string>, context = inBackground) =>
        Effect.flip(plugin.run(args, context)).pipe(
          Effect.map((error) => error.message),
          // A tell that succeeds where it should be refused fails the test.
          Effect.orDie,
        );

      core.work = () =>
        Effect.forEach(
          [
            refusal(["tell", `${quiet}:1`, "Hi."], asOtherAgent),
            refusal(["tell", `${quiet}:1`, "Hi."], outside),
            refusal(["tell", `${quiet}:2`, "Hi."]),
            refusal(["tell", "trg_zzzzzzzzzz:1", "Hi."]),
            refusal(["tell", `${chat}:1`, "Hi."]),
            refusal(["tell", "inbox", "Hi."]),
          ],
          (attempt) => Effect.tap(attempt, (message) => Effect.sync(() => during.push(message))),
        ).pipe(Effect.as("Nothing to tell."));

      yield* publish(core, "custom.mail", email);
      yield* eventually(
        Effect.map(
          firings,
          (rows) => rows.length === 2 && rows.every((row) => row.status === "delivered"),
        ),
      );
      const after = yield* refusal(["tell", `${quiet}:1`, "Hi."]);

      expect(during).toEqual([
        `Only Agent ada, whose Trigger it is, can tell about ${quiet}:1.`,
        `Run this in the Background Turn of ${quiet}:1; there is no CAW_AGENT_ID here.`,
        `No firing ${quiet}:2.`,
        "No firing trg_zzzzzzzzzz:1.",
        `${chat}:1 is a firing of a chat Trigger, which is already delivered to the chat.`,
        "inbox is not a firing reference such as trg_abc123defg:42.",
      ]);
      expect(after).toBe(`The Background Turn of ${quiet}:1 has ended.`);
      // Only the chat Trigger's own task reached the Conversation.
      expect(core.deliveries).toHaveLength(1);
    }).pipe(Effect.provide(sqlite)),
  );

  it.effect("records a Background Turn that fails as skipped", () =>
    Effect.gen(function* () {
      const core = yield* makeCore;
      const plugin = yield* startPlugin(core);

      core.work = failingTurn;
      yield* plugin.run(addQuiet);
      yield* publish(core, "custom.mail", email);
      yield* eventually(Effect.map(firings, (rows) => rows[0]?.status === "skipped"));

      expect(core.deliveries).toEqual([]);
      expect(yield* firings).toMatchObject([
        { event_seq: 1, status: "skipped", reason: "background turn failed" },
      ]);
    }).pipe(Effect.provide(sqlite)),
  );

  it.effect("keeps matching Events while a Background Turn runs, then runs the next", () =>
    Effect.gen(function* () {
      const core = yield* makeCore;
      const plugin = yield* startPlugin(core);
      const gate = yield* Deferred.make<void>();

      core.work = () => Deferred.await(gate).pipe(Effect.as("Done."));
      yield* plugin.run(addQuiet);
      yield* plugin.run(["add", "--on", "custom.ping", "Pong."]);

      yield* publish(core, "custom.mail", email);
      yield* eventually(Effect.sync(() => core.backgroundPrompts.length === 1));
      yield* publish(core, "custom.mail", { ...email, subject: "Lunch?" });
      yield* publish(core, "custom.ping", {});
      yield* eventually(Effect.sync(() => core.deliveries.length === 1));
      yield* settle;
      const whileRunning = yield* firings;

      yield* Deferred.succeed(gate, undefined);
      yield* eventually(
        Effect.map(firings, (rows) => rows.every((row) => row.status === "delivered")),
      );

      expect(whileRunning).toMatchObject([
        { event_seq: 1, status: "pending" },
        { event_seq: 2, status: "pending" },
        { event_seq: 3, status: "delivered" },
      ]);
      expect(core.backgroundPrompts).toHaveLength(2);
      expect(core.backgroundPrompts[1]).toContain("Lunch?");
    }).pipe(Effect.provide(sqlite)),
  );

  it.effect("runs a Background Turn cut short by a restart again at start", () =>
    Effect.gen(function* () {
      const core = yield* makeCore;
      const first = yield* startPlugin(core);

      core.work = () => Effect.never;
      yield* first.run(addQuiet);
      yield* publish(core, "custom.mail", email);
      yield* eventually(Effect.sync(() => core.backgroundPrompts.length === 1));
      yield* first.stop;
      const beforeRestart = yield* firings;

      core.work = () => Effect.succeed("Done.");
      yield* startPlugin(core);
      yield* eventually(Effect.map(firings, (rows) => rows[0]?.status === "delivered"));

      expect(beforeRestart).toMatchObject([{ event_seq: 1, status: "pending" }]);
      expect(core.backgroundPrompts).toHaveLength(2);
      expect(core.backgroundPrompts[1]).toBe(core.backgroundPrompts[0]);
      expect(core.deliveries).toEqual([]);
    }).pipe(Effect.provide(sqlite)),
  );
});
