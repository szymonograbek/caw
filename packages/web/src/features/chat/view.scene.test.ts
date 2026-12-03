import { Option } from "effect";
import { click, expect, given, role, scene, text, withViewInputs } from "foldkit/scene";
import { describe, test } from "vitest";
import { chatMessage, openChat } from "./chat-fixture.ts";
import { Notice, Turn } from "./model.ts";
import { update } from "./update.ts";
import { Placement, view } from "./view.ts";

const chatView = withViewInputs(view, {
  placement: Placement.Full(),
  locale: "en",
  agentName: "Atlas",
  maybeAgentDescription: Option.none(),
  ground: "Crimson",
});

const describedChatView = withViewInputs(view, {
  placement: Placement.Full(),
  locale: "en",
  agentName: "Atlas",
  maybeAgentDescription: Option.some("Plans my week and keeps my notes in order"),
  ground: "Crimson",
});

describe("chat view", () => {
  test("an empty chat greets the person by the agent's name, with the composer under it", () => {
    scene(
      { update, view: chatView() },
      given(openChat({ messages: [] })),
      expect(role("heading", { name: "Hi, I'm Atlas." })).toExist(),
      expect(text(/Ask a question or hand me a task/)).toExist(),
      expect(role("textbox", { name: "Message Atlas" })).toExist(),
      expect(role("button", { name: "Send" })).toExist(),
    );
  });

  test("an empty chat says what the agent does under the greeting when it has a description", () => {
    scene(
      { update, view: describedChatView() },
      given(openChat({ messages: [] })),
      expect(role("heading", { name: "Hi, I'm Atlas." })).toExist(),
      expect(text("Plans my week and keeps my notes in order")).toExist(),
      expect(text(/Ask a question or hand me a task/)).not.toExist(),
    );
  });

  test("the person's message shows as typed, and the agent's reply as Markdown", () => {
    const reply = [
      "## Today",
      "",
      "- Write the **report**",
      "- Call `Ana`",
      "",
      "<img src=x onerror=alert(1)>",
    ].join("\n");

    scene(
      { update, view: chatView() },
      given(
        openChat({
          messages: [
            chatMessage(1, "person", "What is *on* today?"),
            chatMessage(2, "agent", reply),
          ],
        }),
      ),
      expect(text("What is *on* today?")).toExist(),
      expect(role("heading", { name: "Today" })).toExist(),
      expect(role("listitem", { name: "Write the report" })).toExist(),
      expect(role("strong")).toHaveText("report"),
      expect(role("code")).toHaveText("Ana"),
      expect(text("<img src=x onerror=alert(1)>")).toExist(),
      expect(role("img")).not.toExist(),
    );
  });

  test("while the agent works, the send button turns into Stop and its tool calls show", () => {
    scene(
      { update, view: chatView() },
      given(openChat({ turn: Turn.Working({ toolCalls: [{ id: "call-1", name: "WebSearch" }] }) })),
      expect(role("button", { name: "Stop" })).toExist(),
      expect(role("button", { name: "Send" })).not.toExist(),
      expect(role("status", { name: "Atlas is working" })).toExist(),
      expect(text("WebSearch")).toExist(),
    );
  });

  test("Caw's answer to New session shows as a notice the person can dismiss", () => {
    scene(
      { update, view: chatView() },
      given(
        openChat({ maybeNotice: Option.some(Notice.Answered({ text: "Started a new session." })) }),
      ),
      expect(role("status")).toHaveText(/Started a new session\./),
      click(role("button", { name: "Dismiss" })),
      expect(text("Started a new session.")).not.toExist(),
    );
  });
});
