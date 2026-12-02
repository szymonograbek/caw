import type { ChannelCommandName } from "@gloaming/caw-plugin-sdk/channel";
import { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { Caw } from "@gloaming/caw-plugin-sdk/plugin";
import { Effect, Layer, Option, Redacted, Schema } from "effect";
import { Headers, HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";
import { AgentSummary, answer, eventStream, failure } from "./http-answers.ts";
import { WebChat } from "./web-chat.ts";
import { WebMessage, WebStreamEvent } from "./web-message.ts";
import { workspaceRoutes } from "./workspace-api.ts";

const AgentPath = Schema.Struct({ id: AgentId });

const NewAgentBody = Schema.Struct({
  name: Schema.NonEmptyString,
  purpose: Schema.OptionFromOptionalKey(Schema.NonEmptyString),
});

const PostBody = Schema.Struct({ text: Schema.NonEmptyString });

const nonNegativeInt = Schema.FiniteFromString.pipe(
  Schema.decodeTo(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))),
);

const MessagesQuery = Schema.Struct({
  /** Only messages with a greater `seq`; 0 reads from the start. */
  after: nonNegativeInt.pipe(Schema.withDecodingDefaultKey(Effect.succeed("0"))),
  limit: nonNegativeInt.pipe(Schema.withDecodingDefaultKey(Effect.succeed("100"))),
});

const CommandAnswer = Schema.Struct({ text: Schema.String });

/** Every request must carry `Authorization: Bearer <token>`. */
const requireToken = (token: Redacted.Redacted) =>
  HttpRouter.middleware(
    (httpEffect) =>
      Effect.gen(function* () {
        const request = yield* HttpServerRequest.HttpServerRequest;
        const given = Headers.get(request.headers, "authorization");

        if (Option.getOrUndefined(given) !== `Bearer ${Redacted.value(token)}`) {
          return failure(401, "Unauthorized");
        }

        return yield* httpEffect;
      }),
    { global: true },
  );

const routes = HttpRouter.addAll(
  Effect.gen(function* () {
    const caw = yield* Caw;
    const chat = yield* WebChat;

    const command = (name: ChannelCommandName) =>
      answer(
        Effect.gen(function* () {
          const { id } = yield* HttpRouter.schemaPathParams(AgentPath);
          const text = yield* chat.command(id, name);

          return yield* HttpServerResponse.schemaJson(CommandAnswer)({ text });
        }),
      );

    return [
      HttpRouter.route(
        "GET",
        "/agents",
        answer(
          Effect.flatMap(caw.agents, (agents) =>
            HttpServerResponse.schemaJson(Schema.Array(AgentSummary))(agents),
          ),
        ),
      ),
      HttpRouter.route(
        "POST",
        "/agents",
        answer(
          Effect.gen(function* () {
            const body = yield* HttpServerRequest.schemaBodyJson(NewAgentBody);
            const agent = yield* caw.createAgent(body);

            yield* chat.open(agent.id);

            return yield* HttpServerResponse.schemaJson(AgentSummary)(agent, { status: 201 });
          }),
        ),
      ),
      HttpRouter.route(
        "GET",
        "/agents/:id/messages",
        answer(
          Effect.gen(function* () {
            const { id } = yield* HttpRouter.schemaPathParams(AgentPath);
            const { after, limit } = yield* HttpServerRequest.schemaSearchParams(MessagesQuery);
            const messages = yield* chat.messages(id, after, limit);

            return yield* HttpServerResponse.schemaJson(Schema.Array(WebMessage))(messages);
          }),
        ),
      ),
      HttpRouter.route(
        "POST",
        "/agents/:id/messages",
        answer(
          Effect.gen(function* () {
            const { id } = yield* HttpRouter.schemaPathParams(AgentPath);
            const { text } = yield* HttpServerRequest.schemaBodyJson(PostBody);
            const message = yield* chat.post(id, text);

            return yield* HttpServerResponse.schemaJson(WebMessage)(message, { status: 201 });
          }),
        ),
      ),
      HttpRouter.route("POST", "/agents/:id/new", command("new")),
      HttpRouter.route("POST", "/agents/:id/stop", command("stop")),
      HttpRouter.route(
        "GET",
        "/agents/:id/stream",
        answer(
          Effect.gen(function* () {
            const { id } = yield* HttpRouter.schemaPathParams(AgentPath);

            yield* caw.agent(id);

            return eventStream(WebStreamEvent, chat.events(id));
          }),
        ),
      ),
    ];
  }),
);

/** The web Channel's JSON API, behind the bearer token. */
export const webApi = (token: Redacted.Redacted) =>
  Layer.mergeAll(routes, workspaceRoutes, requireToken(token));
