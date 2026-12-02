import { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { Duration, Effect, Schema } from "effect";
import { Command, Dom } from "foldkit";
import { CawApi } from "../../runtime/caw-api.ts";
import { Message } from "./message.ts";
import { SessionCommand } from "./model.ts";

/** The element after the newest message, which scrolling brings into view. */
export const transcriptEndId = "chat-end";

export const LoadHistory = Command.define("LoadHistory", {
  args: { agentId: AgentId },
  messages: [Message.SucceededLoadHistory, Message.FailedLoadHistory],
  execute: ({ agentId }) =>
    Effect.gen(function* () {
      const api = yield* CawApi;
      const messages = yield* api.messages(agentId, 0);

      return Message.SucceededLoadHistory({ messages });
    }).pipe(
      Effect.catchTag("ApiError", ({ problem }) =>
        Effect.succeed(Message.FailedLoadHistory({ problem })),
      ),
    ),
});

/** How long the history may take before the chat shows a placeholder; a local load is usually done well within it. */
const loadingGrace = Duration.millis(300);

export const WaitForLoadingGrace = Command.define("WaitForLoadingGrace", {
  messages: [Message.ElapsedLoadingGrace],
  execute: Effect.sleep(loadingGrace).pipe(Effect.as(Message.ElapsedLoadingGrace())),
});

/** Reads what the stream missed while it was not connected. */
export const CatchUp = Command.define("CatchUp", {
  args: { agentId: AgentId, after: Schema.Int },
  messages: [Message.SucceededCatchUp, Message.FailedCatchUp],
  execute: ({ agentId, after }) =>
    Effect.gen(function* () {
      const api = yield* CawApi;
      const messages = yield* api.messages(agentId, after);

      return Message.SucceededCatchUp({ messages });
    }).pipe(
      Effect.catchTag("ApiError", ({ problem }) =>
        Effect.succeed(Message.FailedCatchUp({ problem })),
      ),
    ),
});

export const PostMessage = Command.define("PostMessage", {
  args: { agentId: AgentId, text: Schema.String },
  messages: [Message.SucceededPostMessage, Message.FailedPostMessage],
  execute: ({ agentId, text }) =>
    Effect.gen(function* () {
      const api = yield* CawApi;
      const message = yield* api.post(agentId, text);

      return Message.SucceededPostMessage({ message });
    }).pipe(
      Effect.catchTag("ApiError", ({ problem }) =>
        Effect.succeed(Message.FailedPostMessage({ text, problem })),
      ),
    ),
});

export const RunSessionCommand = Command.define("RunSessionCommand", {
  args: { agentId: AgentId, command: SessionCommand },
  messages: [Message.SucceededSessionCommand, Message.FailedSessionCommand],
  execute: ({ agentId, command }) =>
    Effect.gen(function* () {
      const api = yield* CawApi;
      const text = yield* api.command(agentId, command);

      return Message.SucceededSessionCommand({ text });
    }).pipe(
      Effect.catchTag("ApiError", ({ problem }) =>
        Effect.succeed(Message.FailedSessionCommand({ problem })),
      ),
    ),
});

export const ScrollToNewest = Command.define("ScrollToNewest", {
  messages: [Message.CompletedScrollToNewest],
  execute: Dom.scrollIntoViewAfterPaint(`#${transcriptEndId}`, { block: "end" }).pipe(
    Effect.as(Message.CompletedScrollToNewest()),
    // The chat may have closed before the frame painted; nothing is left to scroll then.
    Effect.catchTag("ElementNotFound", () => Effect.succeed(Message.CompletedScrollToNewest())),
  ),
});
