import { describe, expect, it } from "@effect/vitest";
import { DateTime, Effect, Option, Result, Schema } from "effect";
import { EventName } from "@gloaming/caw-plugin-sdk/event-log";
import { runProgram } from "../testing/fake-executor.ts";
import { makeMailbox, me } from "../testing/fake-gmail.ts";
import { EverySeconds, runnableProgram, Watch, WatchOutput } from "../watch.ts";
import { renderTemplate } from "../watch-template.ts";
import { gmailInbox } from "./gmail-inbox.ts";

type Mailbox = ReturnType<typeof makeMailbox>;

/** One run of the template for `account`, from `state`, decoded as the Plugin decodes it. */
const poll = (mailbox: Mailbox, state: Schema.Json, account = me) =>
  Effect.gen(function* () {
    const program = yield* Result.match(renderTemplate(gmailInbox, { account }), {
      onFailure: (message) => Effect.die(message),
      onSuccess: Effect.succeed,
    });

    const watch = new Watch({
      name: EventName.make("inbox"),
      program,
      everySeconds: EverySeconds.make(60),
      state,
      lastRunAt: Option.none(),
      lastError: Option.none(),
      createdAt: DateTime.makeUnsafe(0),
    });

    const value = yield* runProgram(runnableProgram(watch), mailbox.tools);

    return yield* Schema.decodeUnknownEffect(WatchOutput)(value);
  });

describe("gmail-inbox template", () => {
  it.effect("first run finds the account and records where the inbox is, publishing nothing", () =>
    Effect.gen(function* () {
      const mailbox = makeMailbox();
      mailbox.receive();

      const output = yield* poll(mailbox, null);

      expect(output.events).toEqual([]);
      expect(output.state).toEqual({
        accountId: mailbox.accountId,
        historyId: mailbox.historyId(),
      });
    }),
  );

  it.effect("an address Executor does not know fails the run", () =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(poll(makeMailbox(), null, "nobody@example.com"));

      expect(error.message).toContain("no Gmail account nobody@example.com");
    }),
  );

  it.effect("publishes each new message's headers once, keyed by account and message", () =>
    Effect.gen(function* () {
      const mailbox = makeMailbox();
      const start = { accountId: mailbox.accountId, historyId: mailbox.historyId() };
      const [first] = mailbox.receive();
      mailbox.receive();

      const output = yield* poll(mailbox, start);

      expect(output.events).toHaveLength(2);
      expect(output.events[0]).toEqual({
        key: `${me}:${first}`,
        data: {
          account: me,
          messageId: first,
          threadId: "t1010",
          from: "Ada <ada0@example.com>",
          to: me,
          subject: `Hello ${first}`,
          snippet: `Preview of ${first}`,
          date: "2026-12-04T08:16:50.000Z",
          labels: ["INBOX", "UNREAD", "Clients"],
        },
      });
      expect(output.state).toEqual({ accountId: mailbox.accountId, historyId: "1020" });
      expect(mailbox.formatsRead()).toEqual(["metadata", "metadata"]);

      const again = yield* poll(mailbox, output.state);

      expect(again.events).toEqual([]);
      expect(again.state).toEqual(output.state);
    }),
  );

  it.effect("takes 25 messages a run and continues from there on the next", () =>
    Effect.gen(function* () {
      const mailbox = makeMailbox();
      const start = { accountId: mailbox.accountId, historyId: mailbox.historyId() };
      const received = Array.from({ length: 30 }, () => mailbox.receive()).flat();

      const first = yield* poll(mailbox, start);
      const second = yield* poll(mailbox, first.state);

      const keys = [...first.events, ...second.events].map((event) => event.key);
      expect(first.events).toHaveLength(25);
      expect(first.warnings).toHaveLength(1);
      expect(second.events).toHaveLength(5);
      expect(keys).toEqual(received.map((id) => `${me}:${id}`));
      expect(second.state).toEqual({
        accountId: mailbox.accountId,
        historyId: mailbox.historyId(),
      });
    }),
  );

  it.effect("takes at most 25 even when one change added more", () =>
    Effect.gen(function* () {
      const mailbox = makeMailbox();
      const start = { accountId: mailbox.accountId, historyId: mailbox.historyId() };
      mailbox.receive(30);

      const output = yield* poll(mailbox, start);

      expect(output.events).toHaveLength(25);
      expect(output.state).toEqual({
        accountId: mailbox.accountId,
        historyId: mailbox.historyId(),
      });
    }),
  );

  it.effect("skips a message deleted before it was read", () =>
    Effect.gen(function* () {
      const mailbox = makeMailbox();
      const start = { accountId: mailbox.accountId, historyId: mailbox.historyId() };
      const [gone = ""] = mailbox.receive();
      const [kept] = mailbox.receive();
      mailbox.deleteMessage(gone);

      const output = yield* poll(mailbox, start);

      expect(output.events.map((event) => event.key)).toEqual([`${me}:${kept}`]);
    }),
  );

  it.effect("a history Gmail forgot starts again from now, with a warning", () =>
    Effect.gen(function* () {
      const mailbox = makeMailbox();
      const start = { accountId: mailbox.accountId, historyId: mailbox.historyId() };
      mailbox.receive();
      mailbox.forgetHistory();

      const output = yield* poll(mailbox, start);

      expect(output.events).toEqual([]);
      expect(output.state).toEqual({
        accountId: mailbox.accountId,
        historyId: mailbox.historyId(),
      });
      expect(output.warnings).toHaveLength(1);
    }),
  );
});
