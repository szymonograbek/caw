import type { ChannelCommandName } from "@gloaming/caw-plugin-sdk/channel";
import { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { Caw } from "@gloaming/caw-plugin-sdk/plugin";
import { Effect, Layer, Redacted, Schema } from "effect";
import { Headers, HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";
import { answer, eventStream, failure } from "./http-answers.ts";
import { apiAccess, hostAccess, RequestAccess } from "./request-access.ts";
import { AgentSummary, agentSummary, NewAgentBody } from "./web-agent.ts";
import { WebChat } from "./web-chat.ts";
import { WebMessage, WebStreamEvent } from "./web-message.ts";
import { workspaceRoutes } from "./workspace-api.ts";

const AgentPath = Schema.Struct({ id: AgentId });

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

/** Answers a refused request; a granted one goes on to `granted`. */
const answerAccess = <E, R>(
  access: RequestAccess,
  granted: Effect.Effect<HttpServerResponse.HttpServerResponse, E, R>,
) =>
  RequestAccess.$match(access, {
    Granted: () => granted,
    ForeignHost: () => Effect.succeed(failure(403, "Forbidden")),
    Unauthenticated: () => Effect.succeed(failure(401, "Unauthorized")),
  });

/** Every request, whatever it asks for, must name this server by a loopback name. */
const requireLoopbackHost = HttpRouter.middleware(
  (httpEffect) =>
    Effect.flatMap(HttpServerRequest.HttpServerRequest, (request) =>
      answerAccess(hostAccess(Headers.get(request.headers, "host")), httpEffect),
    ),
  { global: true },
);

/** API routes need the bearer token or a same-origin page. */
const requireApiCredentials = (token: Redacted.Redacted) =>
  HttpRouter.middleware((httpEffect) =>
    Effect.flatMap(HttpServerRequest.HttpServerRequest, (request) =>
      answerAccess(
        apiAccess(
          {
            authorization: Headers.get(request.headers, "authorization"),
            secFetchSite: Headers.get(request.headers, "sec-fetch-site"),
          },
          Redacted.value(token),
        ),
        httpEffect,
      ),
    ),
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
            HttpServerResponse.schemaJson(Schema.Array(AgentSummary))(agents.map(agentSummary)),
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

            return yield* HttpServerResponse.schemaJson(AgentSummary)(agentSummary(agent), {
              status: 201,
            });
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

/** The API's routes live under this path, so the web client's own routes, such as `/pages/:id`, never meet them. */
const apiPrefix = "/api";

const underApiPrefix = Layer.effect(
  HttpRouter.HttpRouter,
  HttpRouter.HttpRouter.useSync((router) => router.prefixed(apiPrefix)),
);

/** An API path that matches no route answers in JSON, not with the web client's page. */
const unknownRoute = HttpRouter.add("*", "/*", failure(404, "Not found"));

/**
 * The web Channel's JSON API under `/api`, for the bearer token or a page this
 * server served, and only for requests that name it by a loopback name.
 */
export const webApi = (token: Redacted.Redacted) =>
  Layer.mergeAll(
    Layer.mergeAll(routes, workspaceRoutes, unknownRoute).pipe(
      Layer.provide([underApiPrefix, requireApiCredentials(token).layer]),
    ),
    requireLoopbackHost,
  );
