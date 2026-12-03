import { Page, PageEntry, PageWork, WorkspaceEvent } from "@caw/plugin-web/page";
import { WebStreamEvent } from "@caw/plugin-web/web-message";
import { it } from "@effect/vitest";
import { AgentDescription } from "@gloaming/caw-plugin-sdk/agent";
import { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { Context, Effect, Layer, Match, Option, Schema, Stream } from "effect";
import type { HttpBody } from "effect/http";
import { FetchHttpClient, HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http";
import { describe, expect } from "vitest";
import {
  agentId,
  anchor,
  chatMessage,
  draftKey,
  entry,
  page,
  pageId,
  shopping,
  thread,
  threadId,
} from "../testing/fixtures.ts";
import { CommentThread } from "@caw/plugin-web/page-comment";
import { CawApi, ChatFeed, WorkspaceFeed } from "./CawApi.ts";

const encodeEvent = Schema.encodeSync(Schema.fromJsonString(WebStreamEvent));

const sse = (events: ReadonlyArray<WebStreamEvent>) =>
  events.map((event) => `event: ${event._tag}\ndata: ${encodeEvent(event)}\n\n`).join("");

const encodeWorkspaceEvent = Schema.encodeSync(Schema.fromJsonString(WorkspaceEvent));

const encodePage = Schema.encodeSync(Schema.fromJsonString(Page));

const encodeThread = Schema.encodeSync(Schema.fromJsonString(CommentThread));

const encodeThreads = Schema.encodeSync(Schema.fromJsonString(Schema.Array(CommentThread)));

const encodeEntries = Schema.encodeSync(Schema.fromJsonString(Schema.Array(PageEntry)));

const bodyText = (body: HttpBody.HttpBody) =>
  Match.value(body).pipe(
    Match.tag("Uint8Array", ({ body: bytes }) => ` ${new TextDecoder().decode(bytes)}`),
    Match.orElse(() => ""),
  );

const origin = "http://caw.test";

const fakeApi = (status: number, body: string, requests: Array<string>) =>
  CawApi.layer.pipe(
    Layer.provide(
      Layer.succeed(
        HttpClient.HttpClient,
        HttpClient.make((request, url) => {
          requests.push(`${request.method} ${url.pathname}${url.search}${bodyText(request.body)}`);

          return Effect.succeed(
            HttpClientResponse.fromWeb(request, new Response(body, { status })),
          );
        }).pipe(HttpClient.mapRequest(HttpClientRequest.prependUrl(origin))),
      ),
    ),
  );

describe("CawApi", () => {
  it.effect("reads an Agent's live stream as typed events after it opens", () => {
    const reply = chatMessage(2, "agent", "Done. 🐦");

    const events: ReadonlyArray<WebStreamEvent> = [
      WebStreamEvent.cases.Typing.make({ active: true }),
      WebStreamEvent.cases.ToolCall.make({ id: "call-1", name: "Read", input: { path: "a.md" } }),
      WebStreamEvent.cases.Message.make({ message: reply }),
    ];

    const requests: Array<string> = [];

    return Effect.gen(function* () {
      const api = yield* CawApi;
      const feed = yield* Stream.runCollect(api.feed(agentId));

      expect(feed).toEqual([
        ChatFeed.Opened(),
        ...events.map((event) => ChatFeed.Received({ event })),
      ]);
      expect(requests).toEqual([`GET /api/agents/${agentId}/stream`]);
    }).pipe(Effect.provide(fakeApi(200, sse(events), requests)));
  });

  it.effect("reads the workspace's live stream as typed events after it opens", () => {
    const events: ReadonlyArray<WorkspaceEvent> = [
      WorkspaceEvent.cases.ChangedPages.make({}),
      WorkspaceEvent.cases.ChangedWork.make({
        pageId,
        work: PageWork.cases.Working.make({ agentId: shopping.id, agentName: shopping.name }),
      }),
      WorkspaceEvent.cases.ChangedDashboard.make({}),
    ];

    const body = events
      .map((event) => `event: ${event._tag}\ndata: ${encodeWorkspaceEvent(event)}\n\n`)
      .join("");

    const requests: Array<string> = [];

    return Effect.gen(function* () {
      const api = yield* CawApi;
      const feed = yield* Stream.runCollect(api.workspaceFeed);

      expect(feed).toEqual([
        WorkspaceFeed.Opened(),
        ...events.map((event) => WorkspaceFeed.Received({ event })),
      ]);
      expect(requests).toEqual(["GET /api/workspace/stream"]);
    }).pipe(Effect.provide(fakeApi(200, body, requests)));
  });

  it.effect("saves a Page with the text it was edited from, and answers the merged Page", () => {
    const merged = page("Find a GPU.\n\n## Candidates");
    const requests: Array<string> = [];

    return Effect.gen(function* () {
      const api = yield* CawApi;
      const answer = yield* api.savePage(pageId, { base: "", text: "Find a GPU." });

      expect(answer).toEqual(merged);
      expect(requests).toEqual([`PUT /api/pages/${pageId} {"base":"","text":"Find a GPU."}`]);
    }).pipe(Effect.provide(fakeApi(200, encodePage(merged), requests)));
  });

  it.effect("saves a Page as the tab closes with a request the browser keeps going", () => {
    const requests: Array<string> = [];

    const client = HttpClient.make((request, url, _signal, fiber) => {
      const init = Context.getOrUndefined(fiber.context, FetchHttpClient.RequestInit);

      requests.push(
        `${request.method} ${url.pathname}${bodyText(request.body)} keepalive=${String(init?.keepalive)}`,
      );

      return Effect.succeed(
        HttpClientResponse.fromWeb(request, new Response(null, { status: 204 })),
      );
    }).pipe(HttpClient.mapRequest(HttpClientRequest.prependUrl(origin)));

    return Effect.gen(function* () {
      const api = yield* CawApi;

      yield* api.savePageOnUnload(pageId, { base: "", text: "Find a GPU." });

      expect(requests).toEqual([
        `PUT /api/pages/${pageId} {"base":"","text":"Find a GPU."} keepalive=true`,
      ]);
    }).pipe(
      Effect.provide(
        CawApi.layer.pipe(Layer.provide(Layer.succeed(HttpClient.HttpClient, client))),
      ),
    );
  });

  it.effect("creates a draft as the tab closes with a request the browser keeps going", () => {
    const requests: Array<string> = [];

    const client = HttpClient.make((request, url, _signal, fiber) => {
      const init = Context.getOrUndefined(fiber.context, FetchHttpClient.RequestInit);

      requests.push(
        `${request.method} ${url.pathname}${bodyText(request.body)} keepalive=${String(init?.keepalive)}`,
      );

      return Effect.succeed(
        HttpClientResponse.fromWeb(request, new Response(null, { status: 201 })),
      );
    }).pipe(HttpClient.mapRequest(HttpClientRequest.prependUrl(origin)));

    return Effect.gen(function* () {
      const api = yield* CawApi;

      yield* api.createPageOnUnload({
        title: "Homelab",
        parentId: Option.none(),
        content: Option.some({ base: "# Homelab\n\n", text: "# Homelab\n\nFind a GPU." }),
        draft: Option.some(draftKey),
      });

      expect(requests).toEqual([
        `POST /api/pages {"title":"Homelab","parentId":null,"content":{"base":"# Homelab\\n\\n","text":"# Homelab\\n\\nFind a GPU."},"draft":"${draftKey}"} keepalive=true`,
      ]);
    }).pipe(
      Effect.provide(
        CawApi.layer.pipe(Layer.provide(Layer.succeed(HttpClient.HttpClient, client))),
      ),
    );
  });

  it.effect("lists Pages with a missing parent as none", () => {
    const entries = [entry("homelab", "Homelab", Option.none())];

    return Effect.gen(function* () {
      const api = yield* CawApi;

      expect(yield* api.pages).toEqual(entries);
    }).pipe(Effect.provide(fakeApi(200, encodeEntries(entries), [])));
  });

  it.effect("turns a missing Agent into a NotFound problem", () => {
    const requests: Array<string> = [];

    return Effect.gen(function* () {
      const api = yield* CawApi;
      const error = yield* Effect.flip(api.messages(agentId, 0));

      expect(error.problem).toBe("NotFound");
      expect(requests).toEqual([`GET /api/agents/${agentId}/messages?after=0&limit=200`]);
    }).pipe(Effect.provide(fakeApi(404, "Not Found", requests)));
  });

  it.effect("reads each Agent's description, and null as none", () => {
    const body =
      '[{"id":"atlas","name":"Atlas","handle":"atlas","description":"Plans my week"},{"id":"scout","name":"Scout","handle":"scout","description":null}]';

    return Effect.gen(function* () {
      const api = yield* CawApi;

      expect(yield* api.agents).toEqual([
        {
          id: AgentId.make("atlas"),
          name: "Atlas",
          handle: "atlas",
          description: Option.some(AgentDescription.make("Plans my week")),
        },
        { id: AgentId.make("scout"), name: "Scout", handle: "scout", description: Option.none() },
      ]);
    }).pipe(Effect.provide(fakeApi(200, body, [])));
  });

  it.effect("sends a new Agent's description, and leaves it out when there is none", () => {
    const requests: Array<string> = [];
    const answer = '{"id":"atlas","name":"Atlas","handle":"atlas","description":null}';

    return Effect.gen(function* () {
      const api = yield* CawApi;

      yield* api.createAgent({
        name: "Atlas",
        purpose: Option.none(),
        description: Option.some(AgentDescription.make("Plans my week")),
      });
      yield* api.createAgent({ name: "Atlas", purpose: Option.none(), description: Option.none() });

      expect(requests).toEqual([
        'POST /api/agents {"name":"Atlas","description":"Plans my week"}',
        'POST /api/agents {"name":"Atlas"}',
      ]);
    }).pipe(Effect.provide(fakeApi(201, answer, requests)));
  });

  it.effect("turns a body that is not the expected shape into an Unreadable problem", () => {
    return Effect.gen(function* () {
      const api = yield* CawApi;
      const error = yield* Effect.flip(api.agents);

      expect(error.problem).toBe("Unreadable");
    }).pipe(Effect.provide(fakeApi(200, '[{"id":1}]', [])));
  });

  it.effect("lists a Page's comment threads", () => {
    const requests: Array<string> = [];

    return Effect.gen(function* () {
      const api = yield* CawApi;

      expect(yield* api.threads(pageId)).toEqual([thread()]);
      expect(requests).toEqual([`GET /api/pages/${pageId}/comments`]);
    }).pipe(Effect.provide(fakeApi(200, encodeThreads([thread()]), requests)));
  });

  it.effect("starts a thread on a quote, and answers it", () => {
    const requests: Array<string> = [];

    return Effect.gen(function* () {
      const api = yield* CawApi;
      const answer = yield* api.startThread(pageId, { anchor, text: "Quiet enough?" });

      expect(answer).toEqual(thread());
      expect(requests).toEqual([
        `POST /api/pages/${pageId}/comments {"anchor":{"quote":"${anchor.quote}","prefix":"${anchor.prefix}","suffix":"${anchor.suffix}"},"text":"Quiet enough?"}`,
      ]);
    }).pipe(Effect.provide(fakeApi(201, encodeThread(thread()), requests)));
  });

  it.effect("replies to, resolves and reopens a thread", () => {
    const requests: Array<string> = [];

    return Effect.gen(function* () {
      const api = yield* CawApi;
      yield* api.reply(threadId, { text: "Thanks 🐦" });
      yield* api.resolveThread(threadId);
      yield* api.reopenThread(threadId);

      expect(requests).toEqual([
        `POST /api/comments/${threadId}/replies {"text":"Thanks 🐦"}`,
        `POST /api/comments/${threadId}/resolve`,
        `POST /api/comments/${threadId}/reopen`,
      ]);
    }).pipe(Effect.provide(fakeApi(200, encodeThread(thread()), requests)));
  });
});
