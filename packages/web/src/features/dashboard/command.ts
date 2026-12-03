import { Effect } from "effect";
import { Command } from "foldkit";
import { CawApi } from "../../runtime/caw-api.ts";
import { Message } from "./message.ts";

export const LoadDashboard = Command.define("LoadDashboard", {
  messages: [Message.SucceededLoadDashboard, Message.FailedLoadDashboard],
  execute: Effect.gen(function* () {
    const api = yield* CawApi;
    const view = yield* api.dashboard;

    return Message.SucceededLoadDashboard({ view });
  }).pipe(
    Effect.catchTag("ApiError", ({ problem }) =>
      Effect.succeed(Message.FailedLoadDashboard({ problem })),
    ),
  ),
});
