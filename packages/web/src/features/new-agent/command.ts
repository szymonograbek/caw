import { Effect } from "effect";
import { Command } from "foldkit";
import { CawApi } from "../../runtime/caw-api.ts";
import { NewAgent } from "../agents/domain/agent.ts";
import { Message } from "./message.ts";

export const CreateAgent = Command.define("CreateAgent", {
  args: { agent: NewAgent },
  messages: [Message.SucceededCreateAgent, Message.FailedCreateAgent],
  execute: ({ agent }) =>
    Effect.gen(function* () {
      const api = yield* CawApi;
      const created = yield* api.createAgent(agent);

      return Message.SucceededCreateAgent({ agent: created });
    }).pipe(
      Effect.catchTag("ApiError", ({ problem }) =>
        Effect.succeed(Message.FailedCreateAgent({ problem })),
      ),
    ),
});
