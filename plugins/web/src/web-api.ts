import type { ChannelCommandName } from "@gloaming/caw-plugin-sdk/channel";
import { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import type { AgentNotFound } from "@gloaming/caw-plugin-sdk/plugin";
import { Caw } from "@gloaming/caw-plugin-sdk/plugin";
import { Effect, Layer, Option, Redacted, Schema, Stream } from "effect";
import type { HttpBody, HttpServerError } from "effect/http";
import { Headers, HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";
import { WebChat } from "./web-chat.ts";
import { WebMessage, WebStreamEvent } from "./web-message.ts";

const AgentPath = Schema.Struct({ id: AgentId });

const AgentSummary = Schema.Struct({ id: AgentId, name: Schema.String });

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

const failure = (status: number, message: string) =>
  HttpServerResponse.jsonUnsafe({ error: message }, { status });

type HandlerError =
  | AgentNotFound
  | Schema.SchemaError
  | HttpServerError.HttpServerError
  | HttpBody.HttpBodyError;

/** Maps a handler's expected failures to 400 and 404 responses. */
const answer = <R>(
  handler: Effect.Effect<HttpServerResponse.HttpServerResponse, HandlerError, R>,
) =>
  handler.pipe(
    Effect.catchTags({
      AgentNotFound: (error) => Effect.succeed(failure(404, `No agent ${error.agentId}`)),
      SchemaError: (error) => Effect.succeed(failure(400, error.message)),
      HttpServerError: () => Effect.succeed(failure(400, "Unreadable request body")),
      // Responses are encoded from values the API built itself.
      HttpBodyError: (error) => Effect.die(error),
    }),
  );

const encodeEvent = Schema.encodeEffect(Schema.fromJsonString(WebStreamEvent));

/** One Server-Sent Event, named after the event's tag. */
const toSse = (event: WebStreamEvent) =>
  Effect.map(encodeEvent(event), (data) => `event: ${event._tag}\ndata: ${data}\n\n`);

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

            const body = chat.events(id).pipe(Stream.mapEffect(toSse), Stream.encodeText);

            return HttpServerResponse.stream(body, {
              contentType: "text/event-stream",
              headers: { "cache-control": "no-cache" },
            });
          }),
        ),
      ),
    ];
  }),
);

/** The web Channel's JSON API, behind the bearer token. */
export const webApi = (token: Redacted.Redacted) => Layer.mergeAll(routes, requireToken(token));
