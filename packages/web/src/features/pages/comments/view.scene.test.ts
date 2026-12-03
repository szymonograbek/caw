import { ThreadId, ThreadStatus, ThreadWork } from "@caw/plugin-web/page-comment";
import { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { DateTime } from "effect";
import {
  click,
  Command,
  expect,
  given,
  role,
  scene,
  text,
  type,
  within,
  withViewInputs,
} from "foldkit/scene";
import { describe, test } from "vitest";
import { Refresh } from "../../../shared/refresh.ts";
import { pageId } from "../page-fixture.ts";
import {
  agentComment,
  anchor,
  personComment,
  researcher,
  thread,
  threadId,
} from "./comment-fixture.ts";
import { LoadThreads, ResolveThread, StartThread } from "./command.ts";
import { Message } from "./message.ts";
import type { Model } from "./model.ts";
import { Threads } from "./model.ts";
import { init, requestedComment, update } from "./update.ts";
import { view } from "./view.ts";

const rail = withViewInputs(view, { locale: "en" as const, grounds: [] });

const loaded = (threads = [thread()]): Model => ({
  ...init(pageId).model,
  threads: Threads.Loaded({ threads, reload: Refresh.Idle() }),
});

const threadNamed = (quote: string) => role("article", { name: `Comment on “${quote}”` });

const longName = `Homelab Researcher ${"and Power Budget Analyst ".repeat(8)}`.trim();

describe("the comments beside a Page", () => {
  test("with no threads, they say how to start one", () => {
    scene(
      { update, view: rail() },
      given(loaded([])),
      expect(role("heading", { name: "Comments" })).toExist(),
      expect(text(/Select text in the page and choose Comment/)).toExist(),
    );
  });

  test("while the threads load, nothing shows under the heading", () => {
    scene(
      { update, view: rail() },
      given(init(pageId).model),
      expect(role("heading", { name: "Comments" })).toExist(),
      expect(text(/Select text in the page/)).toBeAbsent(),
    );
  });

  test("threads that did not load say so, and load again", () => {
    scene(
      { update, view: rail() },
      given({ ...init(pageId).model, threads: Threads.Failed({ problem: "Unavailable" }) }),
      expect(role("alert")).toHaveText(/The comments did not load/),
      click(role("button", { name: "Try again" })),
      Command.resolve(LoadThreads, Message.SucceededLoadThreads({ pageId, threads: [] })),
      expect(text(/Select text in the page/)).toExist(),
    );
  });

  test("a thread shows its quote, who said what, and an Agent replying", () => {
    const busy = thread({
      comments: [
        personComment("Quiet enough? 🐦"),
        agentComment("Yes, about **11 W** at idle.", "c2", {
          agentId: AgentId.make("agent-long"),
          agentName: longName,
        }),
      ],
      work: ThreadWork.cases.Replying.make(researcher),
    });

    scene(
      { update, view: rail() },
      given(loaded([busy])),
      expect(threadNamed(anchor.quote)).toExist(),
      expect(within(threadNamed(anchor.quote), role("button", { name: anchor.quote }))).toExist(),
      expect(within(threadNamed(anchor.quote), text("You"))).toExist(),
      expect(within(threadNamed(anchor.quote), role("img", { name: longName }))).toExist(),
      expect(text("Homelab Researcher is replying…")).toExist(),
      expect(role("textbox", { name: "Reply" })).toExist(),
    );
  });

  test("a long quote is cut short in the thread's name, and kept whole on its button", () => {
    const quote = `${"A very long passage about power budgets. ".repeat(12)}End.`;

    scene(
      { update, view: rail() },
      given(loaded([thread({ anchor: { quote, prefix: "", suffix: "" } })])),
      expect(role("article", { name: /^Comment on “A very long passage.*…”$/ })).toExist(),
      expect(role("button", { name: quote })).toHaveAttr("title", quote),
    );
  });

  test("a thread whose text is gone stays, and says so", () => {
    scene(
      { update, view: rail() },
      given({ ...loaded(), detached: [threadId] }),
      expect(
        within(threadNamed(anchor.quote), text("The text this comment was on is gone.")),
      ).toExist(),
    );
  });

  test("Resolve waits for Caw, then the thread moves under Resolved", () => {
    const resolved = thread({
      status: ThreadStatus.cases.Resolved.make({ at: DateTime.makeUnsafe("2026-12-03T10:00:00Z") }),
    });

    scene(
      { update, view: rail() },
      given(loaded()),
      click(role("button", { name: "Resolve" })),
      expect(role("button", { name: "Resolving…" })).toBeDisabled(),
      Command.resolve(ResolveThread, Message.SucceededChangeStatus({ thread: resolved })),
      expect(threadNamed(anchor.quote)).toBeAbsent(),
      expect(role("button", { name: "Resolved (1)" })).toHaveAttr("aria-expanded", "false"),
      click(role("button", { name: "Resolved (1)" })),
      expect(within(threadNamed(anchor.quote), role("button", { name: "Reopen" }))).toExist(),
    );
  });

  test("thirty threads all show, each with its own reply field", () => {
    const threads = Array.from({ length: 30 }, (_, index) =>
      thread({
        id: ThreadId.make(`thread-${index}`),
        anchor: { quote: `Quote ${index}`, prefix: "", suffix: "" },
        comments: [personComment(`Comment ${index}`, `comment-${index}`)],
      }),
    );

    scene(
      { update, view: rail() },
      given(loaded(threads)),
      expect(threadNamed("Quote 0")).toExist(),
      expect(threadNamed("Quote 29")).toExist(),
      expect(within(threadNamed("Quote 29"), role("textbox", { name: "Reply" }))).toExist(),
    );
  });
});

describe("a new comment", () => {
  test("opens on the selected quote, and is sent once it has text", () => {
    scene(
      { update, view: rail() },
      given(requestedComment(anchor)(loaded([])).model),
      expect(role("article", { name: "New comment" })).toExist(),
      expect(within(role("article", { name: "New comment" }), text(anchor.quote))).toExist(),
      expect(role("button", { name: "Comment" })).toBeDisabled(),
      type(role("textbox", { name: "Comment on the selected text" }), "Quiet enough?"),
      click(role("button", { name: "Comment" })),
      expect(text("Sending…")).toExist(),
      Command.resolve(StartThread, Message.SucceededStartThread({ thread: thread() })),
      expect(role("article", { name: "New comment" })).toBeAbsent(),
      expect(threadNamed(anchor.quote)).toExist(),
    );
  });

  test("a comment that was not sent says so and keeps its text", () => {
    scene(
      { update, view: rail() },
      given(requestedComment(anchor)(loaded([])).model),
      type(role("textbox", { name: "Comment on the selected text" }), "Quiet enough?"),
      click(role("button", { name: "Comment" })),
      Command.resolve(StartThread, Message.FailedStartThread({ pageId, problem: "Unavailable" })),
      expect(role("alert")).toHaveText(/Your comment was not sent/),
      expect(role("textbox", { name: "Comment on the selected text" })).toHaveValue(
        "Quiet enough?",
      ),
    );
  });
});
