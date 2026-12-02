import { PageId } from "@caw/plugin-web/page";
import { Effect, Schema } from "effect";
import { Command } from "foldkit";
import { CawApi } from "../../../runtime/caw-api.ts";
import { Message } from "./message.ts";

/**
 * Reads the Page. Interruptible, so a reload the person's typing made
 * pointless can never land on screen after a later save.
 */
export const LoadPage = Command.define("LoadPage", {
  args: { pageId: PageId },
  messages: [Message.SucceededLoadPage, Message.FailedLoadPage],
  interrupt: { keyFields: ["pageId"], toKey: ({ pageId }) => pageId },
  execute: ({ pageId }) =>
    Effect.gen(function* () {
      const api = yield* CawApi;
      const page = yield* api.page(pageId);

      return Message.SucceededLoadPage({ page });
    }).pipe(
      Effect.catchTag("ApiError", ({ problem }) =>
        Effect.succeed(Message.FailedLoadPage({ pageId, problem })),
      ),
    ),
});

export const CancelLoadPage = (pageId: PageId) =>
  LoadPage.Interrupt({ pageId }, (outcome) => Message.CompletedCancelLoadPage({ outcome }));

/** Saves the person's text, edited from `base`; Caw answers the merged Page. */
export const SavePage = Command.define("SavePage", {
  args: { pageId: PageId, base: Schema.String, text: Schema.String },
  messages: [Message.SucceededSavePage, Message.FailedSavePage],
  execute: ({ pageId, base, text }) =>
    Effect.gen(function* () {
      const api = yield* CawApi;
      const page = yield* api.savePage(pageId, { base, text });

      return Message.SucceededSavePage({ page });
    }).pipe(
      Effect.catchTag("ApiError", ({ problem }) =>
        Effect.succeed(Message.FailedSavePage({ pageId, problem })),
      ),
    ),
});
