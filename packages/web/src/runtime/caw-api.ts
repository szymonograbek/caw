import { WebMessage, WebStreamEvent } from "@caw/plugin-web/web-message";
import type { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { Context, Data, Effect, Layer, Schema, Stream } from "effect";
import { Sse } from "effect/encoding";
import { FetchHttpClient, HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http";
import { AgentSummary, NewAgent } from "../features/agents/domain/agent.ts";
import { ApiError } from "./api-problem.ts";

/** The Session commands the web Channel takes, as `/agents/:id/<command>`. */
export type SessionCommand = "new" | "stop";

/** What an Agent's live stream yields: first that it is open, then each event. */
export type ChatFeed = Data.TaggedEnum<{
  Opened: {};
  Received: { readonly event: WebStreamEvent };
}>;

export const ChatFeed = Data.taggedEnum<ChatFeed>();

const CommandAnswer = Schema.Struct({ text: Schema.String });

/** The dev and preview servers proxy `/api` to the web Channel and add its bearer token. */
const base = "/api";

const pageSize = 200;

const agentPath = (agentId: AgentId) => `${base}/agents/${encodeURIComponent(agentId)}`;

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

const withJsonBody = <S extends Schema.Constraint>(
  schema: S,
  body: S["Type"],
  request: HttpClientRequest.HttpClientRequest,
) => HttpClientRequest.schemaBodyJson(schema)(request, body).pipe(Effect.mapError(unreadable));

const decodeEvents = Sse.decodeDataSchema(WebStreamEvent);

/** The web Channel's API, the one way the app reaches Caw. */
export class CawApi extends Context.Service<
  CawApi,
  {
    readonly agents: Effect.Effect<ReadonlyArray<AgentSummary>, ApiError>;
    readonly createAgent: (agent: NewAgent) => Effect.Effect<AgentSummary, ApiError>;
    /** Every stored message after `seq`, oldest first. */
    readonly messages: (
      agentId: AgentId,
      after: number,
    ) => Effect.Effect<ReadonlyArray<WebMessage>, ApiError>;
    readonly post: (agentId: AgentId, text: string) => Effect.Effect<WebMessage, ApiError>;
    /** Runs `/new` or `/stop` and answers the text Caw replied with. */
    readonly command: (
      agentId: AgentId,
      command: SessionCommand,
    ) => Effect.Effect<string, ApiError>;
    /** The Agent's chat from now on; it ends or fails when the connection drops. */
    readonly feed: (agentId: AgentId) => Stream.Stream<ChatFeed, ApiError>;
  }
>()("@caw/web/CawApi") {
  /** Needs an `HttpClient`; tests give it a fake one. */
  static readonly layerWithoutClient = Layer.effect(
    CawApi,
    Effect.gen(function* () {
      const client = yield* HttpClient.HttpClient;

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

      const messagePage = (agentId: AgentId, after: number) =>
        read(
          Schema.Array(WebMessage),
          HttpClientRequest.get(`${agentPath(agentId)}/messages`).pipe(
            HttpClientRequest.setUrlParams({ after: String(after), limit: String(pageSize) }),
          ),
        );

      const messagesFrom = (
        agentId: AgentId,
        after: number,
        collected: ReadonlyArray<WebMessage>,
      ): Effect.Effect<ReadonlyArray<WebMessage>, ApiError> =>
        Effect.flatMap(messagePage(agentId, after), (page) => {
          const all = [...collected, ...page];
          const last = page.at(-1);

          if (page.length < pageSize || last === undefined) {
            return Effect.succeed(all);
          }

          return messagesFrom(agentId, last.seq, all);
        });

      return CawApi.of({
        agents: read(Schema.Array(AgentSummary), HttpClientRequest.get(`${base}/agents`)).pipe(
          Effect.withSpan("CawApi.agents"),
        ),
        createAgent: Effect.fn("CawApi.createAgent")(function* (agent: NewAgent) {
          const request = yield* withJsonBody(
            NewAgent,
            agent,
            HttpClientRequest.post(`${base}/agents`),
          );

          return yield* read(AgentSummary, request);
        }),
        messages: Effect.fn("CawApi.messages")(function* (agentId: AgentId, after: number) {
          return yield* messagesFrom(agentId, after, []);
        }),
        post: Effect.fn("CawApi.post")(function* (agentId: AgentId, text: string) {
          const request = yield* withJsonBody(
            Schema.Struct({ text: Schema.String }),
            { text },
            HttpClientRequest.post(`${agentPath(agentId)}/messages`),
          );

          return yield* read(WebMessage, request);
        }),
        command: Effect.fn("CawApi.command")(function* (agentId: AgentId, command: SessionCommand) {
          const answer = yield* read(
            CommandAnswer,
            HttpClientRequest.post(`${agentPath(agentId)}/${command}`),
          );

          return answer.text;
        }),
        feed: (agentId) =>
          Stream.unwrap(
            Effect.map(send(HttpClientRequest.get(`${agentPath(agentId)}/stream`)), (response) =>
              Stream.concat(
                Stream.make(ChatFeed.Opened()),
                response.stream.pipe(
                  Stream.decodeText,
                  Stream.pipeThroughChannel(decodeEvents),
                  Stream.map(({ data }) => ChatFeed.Received({ event: data })),
                  Stream.mapError(unavailable),
                ),
              ),
            ),
          ),
      });
    }),
  );

  static readonly layer = CawApi.layerWithoutClient.pipe(Layer.provide(FetchHttpClient.layer));
}
