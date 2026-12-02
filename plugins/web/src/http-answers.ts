import { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import type { AgentNotFound } from "@gloaming/caw-plugin-sdk/plugin";
import { Effect, Schema, Stream } from "effect";
import type { HttpBody, HttpServerError } from "effect/http";
import { HttpServerResponse } from "effect/http";
import type { PageNotFound } from "./workspace/page-store.ts";

/** How the API names an Agent. */
export const AgentSummary = Schema.Struct({ id: AgentId, name: Schema.String });

export const failure = (status: number, message: string) =>
  HttpServerResponse.jsonUnsafe({ error: message }, { status });

type HandlerError =
  | AgentNotFound
  | PageNotFound
  | Schema.SchemaError
  | HttpServerError.HttpServerError
  | HttpBody.HttpBodyError;

/** Maps a handler's expected failures to 400 and 404 responses. */
export const answer = <R>(
  handler: Effect.Effect<HttpServerResponse.HttpServerResponse, HandlerError, R>,
) =>
  handler.pipe(
    Effect.catchTags({
      AgentNotFound: (error) => Effect.succeed(failure(404, `No agent ${error.agentId}`)),
      PageNotFound: (error) => Effect.succeed(failure(404, `No page ${error.pageId}`)),
      SchemaError: (error) => Effect.succeed(failure(400, error.message)),
      HttpServerError: () => Effect.succeed(failure(400, "Unreadable request body")),
      // Responses are encoded from values the API built itself.
      HttpBodyError: (error) => Effect.die(error),
    }),
  );

/** A Server-Sent Events response: one event per value, named after its `_tag`, after an opening comment. */
export const eventStream = <A extends { readonly _tag: string }, I>(
  schema: Schema.Codec<A, I>,
  events: Stream.Stream<A>,
) => {
  const encode = Schema.encodeEffect(Schema.fromJsonString(schema));

  // The comment line opens the body at once: the server sends the headers
  // with the first chunk, and SSE clients ignore comments.
  const opening = Stream.make(": open\n\n");

  const body = events.pipe(
    Stream.mapEffect((event) =>
      Effect.map(encode(event), (data) => `event: ${event._tag}\ndata: ${data}\n\n`),
    ),
    // Events are values the server built from its own schemas.
    Stream.orDie,
    (encoded) => Stream.concat(opening, encoded),
    Stream.encodeText,
  );

  return HttpServerResponse.stream(body, {
    contentType: "text/event-stream",
    headers: { "cache-control": "no-cache" },
  });
};
