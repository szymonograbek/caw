import { assert, describe, it } from "@effect/vitest";
import { Effect, Option } from "effect";
import { Component } from "effect/ui";
import { HtmlCommand } from "effect/ui/html";
import { Story } from "effect/ui/testing";
import { ApiError } from "#domain/apiProblem";
import { agentId, chatMessage } from "../../../testing/fixtures.ts";
import { openedTranscript } from "../domain/transcript.ts";
import { ChatNoDeps, PostMessage, ReloadChat, RunSessionCommand, transcriptEnd } from "./Chat.ts";
import type { ChatProps } from "./chatModel.ts";
import {
  ChatEvents,
  ChatMessage,
  ChatNotice,
  ChatPlacement,
  Outbox,
  SessionRequest,
} from "./chatModel.ts";

const props: ChatProps = {
  locale: "en",
  agentId,
  agentName: "Atlas",
  maybeDescription: Option.none(),
  ground: "Crimson",
  placement: ChatPlacement.Full(),
  initialDraft: "",
};

const transcript = openedTranscript(agentId, [chatMessage(1, "person", "Hello")]);

const openChat = (overrides: Partial<ChatProps> = {}) =>
  Story.make(ChatNoDeps, { ...props, ...overrides }).pipe(
    Effect.map((s) =>
      s
        .loaded("transcript", transcript)
        .expectExact(HtmlCommand.ScrollIntoView)
        .resolve(HtmlCommand.ScrollIntoView, { found: true }),
    ),
  );

describe("sending", () => {
  it.effect("submitting the draft posts it once and clears the composer until it is stored", () =>
    Effect.gen(function* () {
      const s = yield* openChat();

      s.send(ChatMessage.UpdatedDraft({ value: "  What is on today?  " }))
        .send(ChatMessage.SubmittedDraft())
        .expectExact(PostMessage.make({ agentId, text: "What is on today?" }));
      assert.strictEqual(s.model.draft, "");
      assert.deepStrictEqual(s.model.outbox, Outbox.Posting({ text: "What is on today?" }));

      s.resolve(PostMessage, ChatMessage.SucceededPostMessage({ agentId }));
      assert.deepStrictEqual(s.model.outbox, Outbox.Empty());
    }),
  );

  it.effect("a second submit while the first is posting sends nothing", () =>
    Effect.gen(function* () {
      const s = yield* openChat();

      s.send(ChatMessage.UpdatedDraft({ value: "First" }))
        .send(ChatMessage.SubmittedDraft())
        .expectExact(PostMessage)
        .keepPending(PostMessage)
        .send(ChatMessage.UpdatedDraft({ value: "Again" }))
        .send(ChatMessage.SubmittedDraft())
        .expectExact(PostMessage)
        .resolve(PostMessage, ChatMessage.SucceededPostMessage({ agentId }));
    }),
  );

  it.effect("a blank draft sends nothing", () =>
    Effect.gen(function* () {
      const s = yield* openChat();

      s.send(ChatMessage.UpdatedDraft({ value: "   " }))
        .send(ChatMessage.SubmittedDraft())
        .expectNone();
    }),
  );

  it.effect("a failed post gives the text back and says why", () =>
    Effect.gen(function* () {
      const s = yield* openChat();

      s.send(ChatMessage.UpdatedDraft({ value: "Plan my week" }))
        .send(ChatMessage.SubmittedDraft())
        .resolve(
          PostMessage,
          ChatMessage.FailedPostMessage({ agentId, text: "Plan my week", problem: "Unavailable" }),
        );
      assert.strictEqual(s.model.draft, "Plan my week");
      assert.deepStrictEqual(
        s.model.maybeNotice,
        Option.some(ChatNotice.PostFailed({ problem: "Unavailable" })),
      );
    }),
  );

  it.effect("a failed post keeps what the person typed since", () =>
    Effect.gen(function* () {
      const s = yield* openChat();

      s.send(ChatMessage.UpdatedDraft({ value: "Plan my week" }))
        .send(ChatMessage.SubmittedDraft())
        .keepPending(PostMessage)
        .send(ChatMessage.UpdatedDraft({ value: "And my weekend" }))
        .resolve(
          PostMessage,
          ChatMessage.FailedPostMessage({ agentId, text: "Plan my week", problem: "Unavailable" }),
        );
      assert.strictEqual(s.model.draft, "And my weekend");
    }),
  );
});

describe("the live transcript", () => {
  it.effect("each change to the transcript scrolls to the newest message", () =>
    Effect.gen(function* () {
      const s = yield* openChat();

      s.loaded(
        "transcript",
        openedTranscript(agentId, [
          chatMessage(1, "person", "Hello"),
          chatMessage(2, "agent", "Hi"),
        ]),
      )
        .expectExact(
          HtmlCommand.ScrollIntoView.make({ ref: transcriptEnd, options: { block: "end" } }),
        )
        .resolve(HtmlCommand.ScrollIntoView, { found: true });
    }),
  );

  it.effect("a chat that did not open loads again on Try again", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(ChatNoDeps, props);

      s.loadFailed("transcript", new ApiError({ problem: "Unavailable", cause: undefined }))
        .send(ChatMessage.ClickedRetryLoad())
        .expectExact(ReloadChat.make({ agentId }))
        .resolve(ReloadChat, Component.noop);
    }),
  );
});

describe("session commands", () => {
  it.effect("Stop asks Caw to stop the turn, and Caw's answer shows as a notice", () =>
    Effect.gen(function* () {
      const s = yield* openChat();

      s.send(ChatMessage.ClickedStop()).expectExact(
        RunSessionCommand.make({ agentId, command: "stop" }),
      );
      assert.deepStrictEqual(s.model.sessionRequest, SessionRequest.Running({ command: "stop" }));

      s.resolve(
        RunSessionCommand,
        ChatMessage.SucceededSessionCommand({ agentId, text: "Stopped." }),
      );
      assert.deepStrictEqual(s.model.sessionRequest, SessionRequest.None());
      assert.deepStrictEqual(
        s.model.maybeNotice,
        Option.some(ChatNotice.Answered({ text: "Stopped." })),
      );
    }),
  );

  it.effect("a second Stop while the first runs sends nothing", () =>
    Effect.gen(function* () {
      const s = yield* openChat();

      s.send(ChatMessage.ClickedStop())
        .keepPending(RunSessionCommand)
        .send(ChatMessage.ClickedStop())
        .expectExact(RunSessionCommand)
        .resolve(
          RunSessionCommand,
          ChatMessage.FailedSessionCommand({ agentId, problem: "Unavailable" }),
        );
      assert.deepStrictEqual(
        s.model.maybeNotice,
        Option.some(ChatNotice.CommandFailed({ problem: "Unavailable" })),
      );
    }),
  );

  it.effect("New session asks Caw for a new session", () =>
    Effect.gen(function* () {
      const s = yield* openChat();

      s.send(ChatMessage.ClickedNewSession())
        .expectExact(RunSessionCommand.make({ agentId, command: "new" }))
        .resolve(
          RunSessionCommand,
          ChatMessage.SucceededSessionCommand({ agentId, text: "Started a new session." }),
        );
    }),
  );

  it.effect("closing asks the parent to close the chat", () =>
    Effect.gen(function* () {
      const s = yield* openChat({
        placement: ChatPlacement.Sheet({ fullHref: "/agents/agent-1" }),
      });

      s.send(ChatMessage.ClickedClose()).emitted(ChatEvents.RequestedClose());
    }),
  );
});

describe("opening", () => {
  it.effect("text handed to a chat before it opened starts in the composer", () =>
    Effect.gen(function* () {
      const s = yield* openChat({ initialDraft: "Build my dashboard" });

      assert.strictEqual(s.model.draft, "Build my dashboard");
    }),
  );
});
