import { DashboardView } from "@caw/plugin-web/dashboard-node";
import { NewPage, Page, PageEdit, PageEntry, WorkspaceEvent } from "@caw/plugin-web/page";
import type { DraftKey, PageId } from "@caw/plugin-web/page";
import { CommentThread, NewReply, NewThread } from "@caw/plugin-web/page-comment";
import type { ThreadId } from "@caw/plugin-web/page-comment";
import { WebMessage, WebStreamEvent } from "@caw/plugin-web/web-message";
import type { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { Context, Data, Effect, Layer, Option, PubSub, Schema, Stream } from "effect";
import { Sse } from "effect/encoding";
import { FetchHttpClient, HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http";
import { AgentSummary, NewAgentBody } from "@caw/plugin-web/web-agent";
import { ApiError } from "#domain/apiProblem";

export type SessionCommand = "new" | "stop";

export type ChatFeed = Data.TaggedEnum<{
  Opened: {};
  Received: { readonly event: WebStreamEvent };
}>;

export const ChatFeed = Data.taggedEnum<ChatFeed>();

export type WorkspaceFeed = Data.TaggedEnum<{
  Opened: {};
  Received: { readonly event: WorkspaceEvent };
}>;

export const WorkspaceFeed = Data.taggedEnum<WorkspaceFeed>();

const CommandAnswer = Schema.Struct({ text: Schema.String });

const base = "/api";

const pageSize = 200;

const agentPath = (agentId: AgentId) => `${base}/agents/${encodeURIComponent(agentId)}`;

const pagePath = (pageId: PageId) => `${base}/pages/${encodeURIComponent(pageId)}`;

const threadPath = (threadId: ThreadId) => `${base}/comments/${encodeURIComponent(threadId)}`;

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

const pageEditRequest = (pageId: PageId, edit: PageEdit) =>
  withJsonBody(PageEdit, edit, HttpClientRequest.put(pagePath(pageId)));

const newPageRequest = (page: NewPage) =>
  withJsonBody(NewPage, page, HttpClientRequest.post(`${base}/pages`));

/** Sends `request` so the browser keeps it going after the page is gone. */
const keepingAlive = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  effect.pipe(Effect.provideService(FetchHttpClient.RequestInit, { keepalive: true }));

const decodeChatEvents = Sse.decodeDataSchema(WebStreamEvent);

const decodeWorkspaceEvents = Sse.decodeDataSchema(WorkspaceEvent);

export class CawApi extends Context.Service<
  CawApi,
  {
    readonly agents: Effect.Effect<ReadonlyArray<AgentSummary>, ApiError>;
    readonly createAgent: (agent: NewAgentBody) => Effect.Effect<AgentSummary, ApiError>;
    readonly messages: (
      agentId: AgentId,
      after: number,
    ) => Effect.Effect<ReadonlyArray<WebMessage>, ApiError>;
    readonly post: (agentId: AgentId, text: string) => Effect.Effect<WebMessage, ApiError>;
    readonly posted: (agentId: AgentId) => Stream.Stream<WebMessage>;
    readonly command: (
      agentId: AgentId,
      command: SessionCommand,
    ) => Effect.Effect<string, ApiError>;
    readonly feed: (agentId: AgentId) => Stream.Stream<ChatFeed, ApiError>;
    readonly mainAgent: Effect.Effect<AgentSummary, ApiError>;
    readonly dashboard: Effect.Effect<DashboardView, ApiError>;
    readonly pages: Effect.Effect<ReadonlyArray<PageEntry>, ApiError>;
    readonly createPage: (page: NewPage) => Effect.Effect<Page, ApiError>;
    /** Creates a draft as its tab closes, as `savePageOnUnload` saves a Page. */
    readonly createPageOnUnload: (page: NewPage) => Effect.Effect<void, ApiError>;
    /** The Page the draft `draft` became, or none when it has not become one. */
    readonly draftPage: (draft: DraftKey) => Effect.Effect<Option.Option<Page>, ApiError>;
    readonly page: (pageId: PageId) => Effect.Effect<Page, ApiError>;
    readonly savePage: (pageId: PageId, edit: PageEdit) => Effect.Effect<Page, ApiError>;
    /**
     * Saves a Page as its tab closes: the browser keeps the request (`keepalive`, at most 64 KiB)
     * going after the page is gone. Start it inside the `pagehide` listener itself.
     */
    readonly savePageOnUnload: (pageId: PageId, edit: PageEdit) => Effect.Effect<void, ApiError>;
    readonly threads: (pageId: PageId) => Effect.Effect<ReadonlyArray<CommentThread>, ApiError>;
    readonly startThread: (
      pageId: PageId,
      thread: NewThread,
    ) => Effect.Effect<CommentThread, ApiError>;
    readonly reply: (threadId: ThreadId, reply: NewReply) => Effect.Effect<CommentThread, ApiError>;
    readonly resolveThread: (threadId: ThreadId) => Effect.Effect<CommentThread, ApiError>;
    readonly reopenThread: (threadId: ThreadId) => Effect.Effect<CommentThread, ApiError>;
    readonly workspaceFeed: Stream.Stream<WorkspaceFeed, ApiError>;
  }
>()("@caw/web/CawApi") {
  static readonly layer = Layer.effect(
    CawApi,
    Effect.gen(function* () {
      const client = yield* HttpClient.HttpClient;
      const posts = yield* PubSub.unbounded<WebMessage>();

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

      const eventText = (path: string) =>
        Effect.map(send(HttpClientRequest.get(path)), (response) =>
          response.stream.pipe(Stream.decodeText),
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
        createAgent: Effect.fn("CawApi.createAgent")(function* (agent: NewAgentBody) {
          const request = yield* withJsonBody(
            NewAgentBody,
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

          const message = yield* read(WebMessage, request);

          yield* PubSub.publish(posts, message);

          return message;
        }),
        posted: (agentId) =>
          Stream.fromPubSub(posts).pipe(Stream.filter((message) => message.agentId === agentId)),
        command: Effect.fn("CawApi.command")(function* (agentId: AgentId, command: SessionCommand) {
          const answer = yield* read(
            CommandAnswer,
            HttpClientRequest.post(`${agentPath(agentId)}/${command}`),
          );

          return answer.text;
        }),
        feed: (agentId) =>
          Stream.unwrap(
            Effect.map(eventText(`${agentPath(agentId)}/stream`), (text) =>
              Stream.concat(
                Stream.make(ChatFeed.Opened()),
                text.pipe(
                  Stream.pipeThroughChannel(decodeChatEvents),
                  Stream.map(({ data }) => ChatFeed.Received({ event: data })),
                  Stream.mapError(unavailable),
                ),
              ),
            ),
          ),
        mainAgent: read(AgentSummary, HttpClientRequest.get(`${base}/main`)).pipe(
          Effect.withSpan("CawApi.mainAgent"),
        ),
        dashboard: read(DashboardView, HttpClientRequest.get(`${base}/dashboard`)).pipe(
          Effect.withSpan("CawApi.dashboard"),
        ),
        pages: read(Schema.Array(PageEntry), HttpClientRequest.get(`${base}/pages`)).pipe(
          Effect.withSpan("CawApi.pages"),
        ),
        createPage: Effect.fn("CawApi.createPage")(function* (page: NewPage) {
          const request = yield* newPageRequest(page);

          return yield* read(Page, request);
        }),
        createPageOnUnload: Effect.fn("CawApi.createPageOnUnload")(function* (page: NewPage) {
          const request = yield* newPageRequest(page);

          yield* keepingAlive(send(request));
        }),
        draftPage: Effect.fn("CawApi.draftPage")(function* (draft: DraftKey) {
          return yield* read(
            Page,
            HttpClientRequest.get(`${base}/drafts/${encodeURIComponent(draft)}`),
          ).pipe(
            Effect.asSome,
            Effect.catchIf(
              (error) => error.problem === "NotFound",
              () => Effect.succeedNone,
            ),
          );
        }),
        page: Effect.fn("CawApi.page")(function* (pageId: PageId) {
          return yield* read(Page, HttpClientRequest.get(pagePath(pageId)));
        }),
        savePage: Effect.fn("CawApi.savePage")(function* (pageId: PageId, edit: PageEdit) {
          const request = yield* pageEditRequest(pageId, edit);

          return yield* read(Page, request);
        }),
        savePageOnUnload: Effect.fn("CawApi.savePageOnUnload")(function* (
          pageId: PageId,
          edit: PageEdit,
        ) {
          const request = yield* pageEditRequest(pageId, edit);

          yield* keepingAlive(send(request));
        }),
        threads: Effect.fn("CawApi.threads")(function* (pageId: PageId) {
          return yield* read(
            Schema.Array(CommentThread),
            HttpClientRequest.get(`${pagePath(pageId)}/comments`),
          );
        }),
        startThread: Effect.fn("CawApi.startThread")(function* (pageId: PageId, thread: NewThread) {
          const request = yield* withJsonBody(
            NewThread,
            thread,
            HttpClientRequest.post(`${pagePath(pageId)}/comments`),
          );

          return yield* read(CommentThread, request);
        }),
        reply: Effect.fn("CawApi.reply")(function* (threadId: ThreadId, reply: NewReply) {
          const request = yield* withJsonBody(
            NewReply,
            reply,
            HttpClientRequest.post(`${threadPath(threadId)}/replies`),
          );

          return yield* read(CommentThread, request);
        }),
        resolveThread: Effect.fn("CawApi.resolveThread")(function* (threadId: ThreadId) {
          return yield* read(
            CommentThread,
            HttpClientRequest.post(`${threadPath(threadId)}/resolve`),
          );
        }),
        reopenThread: Effect.fn("CawApi.reopenThread")(function* (threadId: ThreadId) {
          return yield* read(
            CommentThread,
            HttpClientRequest.post(`${threadPath(threadId)}/reopen`),
          );
        }),
        workspaceFeed: Stream.unwrap(
          Effect.map(eventText(`${base}/workspace/stream`), (text) =>
            Stream.concat(
              Stream.make(WorkspaceFeed.Opened()),
              text.pipe(
                Stream.pipeThroughChannel(decodeWorkspaceEvents),
                Stream.map(({ data }) => WorkspaceFeed.Received({ event: data })),
                Stream.mapError(unavailable),
              ),
            ),
          ),
        ),
      });
    }),
  );
}
