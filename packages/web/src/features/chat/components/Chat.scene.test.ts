import { describe, it } from "@effect/vitest";
import { Effect, Option } from "effect";
import { HtmlCommand } from "effect/ui/html";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { ApiError } from "#domain/apiProblem";
import { agentId, chatMessage, shopping } from "../../../testing/fixtures.ts";
import type { Transcript } from "../domain/transcript.ts";
import { Connection, openedTranscript, Turn } from "../domain/transcript.ts";
import { ChatNoDeps, RunSessionCommand } from "./Chat.ts";
import type { ChatProps } from "./chatModel.ts";
import { ChatEvents, ChatMessage, ChatPlacement } from "./chatModel.ts";

const props: ChatProps = {
  locale: "en",
  agentId,
  agentName: "Atlas",
  maybeDescription: Option.none(),
  ground: "Crimson",
  placement: ChatPlacement.Full(),
  initialDraft: "",
};

const newSession = HtmlLocator.role("button", { name: "New session" });

const hello = openedTranscript(agentId, [chatMessage(1, "person", "Hello")]);

const chatWith = (transcript: Transcript, overrides: Partial<ChatProps> = {}) =>
  HtmlScene.make(ChatNoDeps, { ...props, ...overrides }).pipe(
    Effect.map((s) =>
      s.loaded("transcript", transcript).resolve(HtmlCommand.ScrollIntoView, { found: true }),
    ),
  );

describe("chat view", () => {
  it.effect("an empty chat greets the person by the agent's name, with the composer under it", () =>
    Effect.gen(function* () {
      const s = yield* chatWith(openedTranscript(agentId, []));

      s.expect(HtmlLocator.role("heading", { name: "Hi, I'm Atlas." }))
        .toExist()
        .expect(Locator.text("Ask a question or hand me a task"))
        .toExist()
        .expect(HtmlLocator.role("textbox", { name: "Message Atlas" }))
        .toExist()
        .expect(HtmlLocator.role("button", { name: "Send" }))
        .toExist()
        .expect(newSession)
        .toBeAbsent();
    }),
  );

  it.effect("New session shows once the chat has a message", () =>
    Effect.gen(function* () {
      const s = yield* chatWith(hello);

      s.expect(newSession).toHaveAttribute("aria-disabled", false);
    }),
  );

  it.effect(
    "an empty chat says what the agent does under the greeting when it has a description",
    () =>
      Effect.gen(function* () {
        const s = yield* chatWith(openedTranscript(agentId, []), {
          maybeDescription: Option.some("Plans my week and keeps my notes in order"),
        });

        s.expect(HtmlLocator.role("heading", { name: "Hi, I'm Atlas." }))
          .toExist()
          .expect(Locator.text("Plans my week and keeps my notes in order"))
          .toExist()
          .expect(Locator.text("Ask a question or hand me a task"))
          .toBeAbsent();
      }),
  );

  it.effect("the person's message shows as typed, and the agent's reply as Markdown", () =>
    Effect.gen(function* () {
      const reply = [
        "## Today",
        "",
        "- Write the **report**",
        "- Call `Ana`",
        "",
        "<img src=x onerror=alert(1)>",
      ].join("\n");

      const s = yield* chatWith(
        openedTranscript(agentId, [
          chatMessage(1, "person", "What is *on* today?"),
          chatMessage(2, "agent", reply),
        ]),
      );

      s.expect(Locator.text("What is *on* today?"))
        .toExist()
        .expect(HtmlLocator.role("heading", { name: "Today" }))
        .toExist()
        .expect(HtmlLocator.role("list"))
        .toHaveText(/Write the report/)
        .expect(HtmlLocator.role("strong"))
        .toHaveText("report")
        .expect(HtmlLocator.role("code"))
        .toHaveText("Ana")
        .expect(Locator.text("<img src=x onerror=alert(1)>"))
        .toExist()
        .expect(HtmlLocator.role("img"))
        .toBeAbsent();
    }),
  );

  it.effect("while the agent works, the send button turns into Stop and its tool calls show", () =>
    Effect.gen(function* () {
      const s = yield* chatWith({
        ...hello,
        turn: Turn.Working({ toolCalls: [{ id: "call-1", name: "WebSearch" }] }),
      });

      s.expect(HtmlLocator.role("button", { name: "Stop" }))
        .toExist()
        .expect(HtmlLocator.role("button", { name: "Send" }))
        .toBeAbsent()
        .expect(HtmlLocator.role("status", { name: "Atlas is working" }))
        .toExist()
        .expect(Locator.text("WebSearch"))
        .toExist();
    }),
  );

  it.effect("Caw's answer to New session shows as a notice the person can dismiss", () =>
    Effect.gen(function* () {
      const s = yield* chatWith(hello);

      s.click(newSession)
        .resolve(
          RunSessionCommand,
          ChatMessage.SucceededSessionCommand({ agentId, text: "Started a new session." }),
        )
        .expect(HtmlLocator.role("status"))
        .toHaveText(/Started a new session\./)
        .click(HtmlLocator.role("button", { name: "Dismiss" }))
        .expect(Locator.text("Started a new session."))
        .toBeAbsent();
    }),
  );

  it.effect("a dropped stream says it is reconnecting", () =>
    Effect.gen(function* () {
      const s = yield* chatWith({ ...hello, connection: Connection.Lost() });

      s.expect(HtmlLocator.role("status")).toHaveText("Reconnecting…");
    }),
  );
});

describe("opening", () => {
  it.effect("while the history loads, the chat holds its place with placeholder rows", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(ChatNoDeps, props);

      s.keepPending("transcript")
        .expect(HtmlLocator.role("status", { name: "Loading messages" }))
        .toExist()
        .expect(newSession)
        .toBeAbsent();
    }),
  );

  it.effect("a chat that did not open says why, with a way to try again", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(ChatNoDeps, props);

      s.loadFailed("transcript", new ApiError({ problem: "NotFound", cause: 404 }))
        .expect(HtmlLocator.role("heading", { name: "This chat did not open" }))
        .toExist()
        .expect(Locator.text("This agent does not exist."))
        .toExist()
        .expect(HtmlLocator.role("button", { name: "Try again" }))
        .toExist();
    }),
  );
});

describe("the chat sheet", () => {
  it.effect("offers New session only once the chat has a message", () =>
    Effect.gen(function* () {
      const sheet = { placement: ChatPlacement.Sheet({ fullHref: `/agents/${agentId}` }) };
      const empty = yield* chatWith(openedTranscript(agentId, []), sheet);
      const started = yield* chatWith(hello, sheet);

      empty.expect(newSession).toBeAbsent();
      started.expect(newSession).toExist();
    }),
  );

  it.effect("links to the full chat and asks its parent to close it", () =>
    Effect.gen(function* () {
      const s = yield* chatWith(hello, {
        placement: ChatPlacement.Sheet({ fullHref: `/agents/${agentId}` }),
        maybeDescription: Option.some("Plans my week"),
      });

      s.expect(HtmlLocator.role("heading", { name: "Atlas" }))
        .toExist()
        .expect(Locator.text("Plans my week"))
        .toExist()
        .expect(HtmlLocator.role("link", { name: "Open full chat" }))
        .toHaveAttribute("href", `/agents/${agentId}`)
        .click(HtmlLocator.role("button", { name: "Close chat" }))
        .emitted(ChatEvents.RequestedClose());
    }),
  );
});

describe("switching agents", () => {
  it.effect(
    "the previous chat stays whole until the next agent's history arrives, then the next one shows with its own empty draft",
    () =>
      Effect.gen(function* () {
        const s = yield* chatWith(hello, {
          placement: ChatPlacement.Sheet({ fullHref: `/agents/${agentId}` }),
        });

        s.type(HtmlLocator.role("textbox", { name: "Message Atlas" }), "Half a thought")
          .props((current) => ({
            ...current,
            agentId: shopping.id,
            agentName: "Shopper",
            placement: ChatPlacement.Sheet({ fullHref: `/agents/${shopping.id}` }),
          }))
          .expect(HtmlLocator.role("heading", { name: "Atlas" }))
          .toExist()
          .expect(Locator.text("Hello"))
          .toExist()
          .expect(HtmlLocator.role("textbox", { name: "Message Atlas" }))
          .toHaveValue("Half a thought")
          .expect(HtmlLocator.role("heading", { name: "Shopper" }))
          .toBeAbsent()
          .loaded("transcript", openedTranscript(shopping.id, [chatMessage(1, "agent", "Ready")]))
          .expect(HtmlLocator.role("heading", { name: "Shopper" }))
          .toExist()
          .expect(Locator.text("Ready"))
          .toExist()
          .expect(Locator.text("Hello"))
          .toBeAbsent()
          .expect(HtmlLocator.role("textbox", { name: "Message Shopper" }))
          .toHaveValue("")
          .resolve(HtmlCommand.ScrollIntoView, { found: true });
      }),
  );
});
