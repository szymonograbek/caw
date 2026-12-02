import { NewPage } from "@caw/plugin-web/page";
import { Effect } from "effect";
import { Command } from "foldkit";
import { CawApi } from "../../../runtime/caw-api.ts";
import { Message } from "./message.ts";

export const CreatePage = Command.define("CreatePage", {
  args: { page: NewPage },
  messages: [Message.SucceededCreatePage, Message.FailedCreatePage],
  execute: ({ page }) =>
    Effect.gen(function* () {
      const api = yield* CawApi;
      const created = yield* api.createPage(page);

      return Message.SucceededCreatePage({ page: created });
    }).pipe(
      Effect.catchTag("ApiError", ({ problem }) =>
        Effect.succeed(Message.FailedCreatePage({ problem })),
      ),
    ),
});
