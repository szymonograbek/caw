import { Effect } from "effect";
import { Command } from "foldkit";
import { CawApi } from "../../../runtime/caw-api.ts";
import { Message } from "./message.ts";

export const LoadPages = Command.define("LoadPages", {
  messages: [Message.SucceededLoadPages, Message.FailedLoadPages],
  execute: Effect.gen(function* () {
    const api = yield* CawApi;
    const entries = yield* api.pages;

    return Message.SucceededLoadPages({ entries });
  }).pipe(
    Effect.catchTag("ApiError", ({ problem }) =>
      Effect.succeed(Message.FailedLoadPages({ problem })),
    ),
  ),
});
