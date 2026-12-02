import { Effect, Schema } from "effect";
import { Command } from "foldkit";
import { load, pushUrl, replaceUrl } from "foldkit/navigation";
import { CawApi } from "./runtime/caw-api.ts";
import { Message } from "./message.ts";

export const LoadAgents = Command.define("LoadAgents", {
  messages: [Message.SucceededLoadAgents, Message.FailedLoadAgents],
  execute: Effect.gen(function* () {
    const api = yield* CawApi;
    const agents = yield* api.agents;

    return Message.SucceededLoadAgents({ agents });
  }).pipe(
    Effect.catchTag("ApiError", ({ problem }) =>
      Effect.succeed(Message.FailedLoadAgents({ problem })),
    ),
  ),
});

export const PushUrl = Command.define("PushUrl", {
  args: { url: Schema.String },
  messages: [Message.CompletedNavigate],
  execute: ({ url }) => pushUrl(url).pipe(Effect.as(Message.CompletedNavigate())),
});

/** Moves to `url` without a history entry, for a page that only forwards somewhere else. */
export const ReplaceUrl = Command.define("ReplaceUrl", {
  args: { url: Schema.String },
  messages: [Message.CompletedNavigate],
  execute: ({ url }) => replaceUrl(url).pipe(Effect.as(Message.CompletedNavigate())),
});

export const LoadExternal = Command.define("LoadExternal", {
  args: { href: Schema.String },
  messages: [Message.CompletedLoadExternal],
  execute: ({ href }) => load(href).pipe(Effect.as(Message.CompletedLoadExternal())),
});
