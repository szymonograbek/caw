import { NewPage, PageEdit } from "@caw/plugin-web/page";
import type { PageId } from "@caw/plugin-web/page";
import type { ThreadId } from "@caw/plugin-web/page-comment";
import type { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { Effect, Schema, Stream } from "effect";
import { Sse } from "effect/encoding";
import { FetchHttpClient, HttpClientRequest, HttpClientResponse } from "effect/http";
import type { HttpClient } from "effect/http";
import { ApiError } from "#domain/apiProblem";

/**
 * How `CawApi` talks HTTP to the web Channel: its paths, the request bodies it sends, and how
 * a response or an event stream becomes a value or an `ApiError`.
 */

export const base = "/api";

export const agentPath = (agentId: AgentId) => `${base}/agents/${encodeURIComponent(agentId)}`;

export const pagePath = (pageId: PageId) => `${base}/pages/${encodeURIComponent(pageId)}`;

export const threadPath = (threadId: ThreadId) =>
  `${base}/comments/${encodeURIComponent(threadId)}`;

const problemOf = (status: number) => {
  if (status === 404) {
    return "NotFound" as const;
  }

  return status >= 500 ? ("Unavailable" as const) : ("Rejected" as const);
};

const unavailable = (cause: unknown) => new ApiError({ problem: "Unavailable", cause });

const unreadable = (cause: unknown) => new ApiError({ problem: "Unreadable", cause });

const requireOk = (response: HttpClientResponse.HttpClientResponse) =>
  response.status >= 200 && response.status < 300
    ? Effect.succeed(response)
    : Effect.fail(new ApiError({ problem: problemOf(response.status), cause: response.status }));

export const withJsonBody = <S extends Schema.Constraint>(
  schema: S,
  body: S["Type"],
  request: HttpClientRequest.HttpClientRequest,
) => HttpClientRequest.schemaBodyJson(schema)(request, body).pipe(Effect.mapError(unreadable));

export const pageEditRequest = (pageId: PageId, edit: PageEdit) =>
  withJsonBody(PageEdit, edit, HttpClientRequest.put(pagePath(pageId)));

export const newPageRequest = (page: NewPage) =>
  withJsonBody(NewPage, page, HttpClientRequest.post(`${base}/pages`));

/** Sends `request` so the browser keeps it going after the page is gone. */
export const keepingAlive = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  effect.pipe(Effect.provideService(FetchHttpClient.RequestInit, { keepalive: true }));

/**
 * Requests over `client`: `send` fails on a status outside 2xx, `read` decodes the body with
 * `schema`, and `events` decodes the Server-Sent Events at `path` with `schema`.
 */
export const cawApiHttp = (client: HttpClient.HttpClient) => {
  const send = (request: HttpClientRequest.HttpClientRequest) =>
    client.execute(request).pipe(Effect.mapError(unavailable), Effect.flatMap(requireOk));

  const read = <S extends Schema.Constraint>(
    schema: S,
    request: HttpClientRequest.HttpClientRequest,
  ) =>
    send(request).pipe(
      Effect.flatMap((response) =>
        HttpClientResponse.schemaBodyJson(schema)(response).pipe(Effect.mapError(unreadable)),
      ),
    );

  const events = <A>(path: string, schema: Schema.ConstraintDecoder<A>) => {
    const decode = Sse.decodeDataSchema(schema);

    return Effect.map(send(HttpClientRequest.get(path)), (response) =>
      response.stream.pipe(
        Stream.decodeText,
        Stream.pipeThroughChannel(decode),
        Stream.map(({ data }) => data),
        Stream.mapError(unavailable),
      ),
    );
  };

  return { send, read, events };
};
