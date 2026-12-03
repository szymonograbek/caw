import * as Fs from "node:fs/promises";
import { fromDefinition } from "@caw/core/loaded-plugin";
import type { FakeHarness } from "@caw/core/testing/fake-harness";
import { makeFakeHarness } from "@caw/core/testing/fake-harness";
import {
  eventually,
  runCliCommand,
  startHarnessWith,
  temporaryHome,
  testCoreLayer,
} from "@caw/core/testing/test-daemon";
import { ConfigProvider, Effect, Layer, Ref, Schema } from "effect";
import { FetchHttpClient, HttpClient, HttpClientRequest } from "effect/http";
import { WebClientFiles } from "../client/web-client-files.ts";
import { webPlugin } from "../index.ts";
import { AgentSummary } from "../web-agent.ts";

/**
 * Core over a fresh temporary `CAW_HOME` and the environment `env`, and an
 * HTTP client for the API.
 */
export const daemonWith = (env: Readonly<Record<string, string>>) =>
  Layer.mergeAll(
    Layer.unwrap(Effect.map(temporaryHome, (home) => testCoreLayer(home))),
    FetchHttpClient.layer,
  ).pipe(Layer.provideMerge(ConfigProvider.layer(ConfigProvider.fromUnknown(env))));

/** A daemon whose web Channel takes a free port, as a dev checkout's does. */
export const daemon = daemonWith({ CAW_WEB_PORT: "0" });

const StoredMessage = Schema.Struct({
  seq: Schema.Int,
  role: Schema.String,
  text: Schema.String,
});

const Messages = Schema.Array(StoredMessage);

/** `caw web` prints `app <url>`, `url <url>` and `token <token>` lines. */
const Connection = Schema.Struct({ app: Schema.String, url: Schema.String, token: Schema.String });

const connection = Effect.flatMap(runCliCommand("web"), (printed) =>
  Schema.decodeUnknownEffect(Connection)(
    Object.fromEntries(printed.split("\n").map((line) => line.split(/\s+/, 2))),
  ),
);

/**
 * Starts core with the fake Harness and the web Plugin serving `client` as
 * the web client's build (path to file), and an HTTP client for its API.
 */
export const setupWeb = (client: Readonly<Record<string, Blob>>) =>
  Effect.gen(function* () {
    const harness = yield* makeFakeHarness;

    yield* startHarnessWith(harness, [fromDefinition(webPlugin(WebClientFiles.fromFiles(client)))]);

    const { app, url, token } = yield* connection;
    const http = yield* HttpClient.HttpClient;

    /** Sends `request`, whose path is relative to the API's `/api` root. */
    const call = (request: HttpClientRequest.HttpClientRequest, bearer = token) =>
      http.execute(
        request.pipe(
          HttpClientRequest.prependUrl(`${url}/api`),
          HttpClientRequest.bearerToken(bearer),
        ),
      );

    const json = <A, I>(schema: Schema.Codec<A, I>, request: HttpClientRequest.HttpClientRequest) =>
      Effect.flatMap(call(request), (response) =>
        Effect.flatMap(response.json, Schema.decodeUnknownEffect(schema)),
      );

    /** `POST /agents`; `fields` adds what the body may carry beside the name. */
    const createAgent = (name: string, fields: Readonly<{ description?: string }> = {}) =>
      json(
        AgentSummary,
        HttpClientRequest.post("/agents").pipe(
          HttpClientRequest.bodyJsonUnsafe({ name, ...fields }),
        ),
      );

    const post = (agentId: string, text: string) =>
      call(
        HttpClientRequest.post(`/agents/${agentId}/messages`).pipe(
          HttpClientRequest.bodyJsonUnsafe({ text }),
        ),
      );

    const messages = (agentId: string, after = 0) =>
      json(Messages, HttpClientRequest.get(`/agents/${agentId}/messages?after=${after}`));

    const messageCount = (agentId: string, count: number) =>
      eventually(Effect.map(messages(agentId), (all) => all.length >= count));

    return { harness, app, url, http, call, json, createAgent, post, messages, messageCount };
  });

/** The web Plugin with no web client build. */
export const setupWebApi = setupWeb({});

/** An Agent writing on the Page with its own file tools. */
export const writeAsAgent = (id: string, content: string) =>
  Effect.flatMap(runCliCommand("page", ["path", id]), (path) =>
    Effect.promise(() => Fs.writeFile(path, content)),
  );

/** Every prompt the fake Harness received in Sessions of this Agent. */
export const promptsTo = (harness: FakeHarness, agentId: string) =>
  Effect.flatMap(Ref.get(harness.sessions), (sessions) =>
    Effect.map(
      Effect.forEach(
        sessions.filter((session) => session.request.agentId === agentId),
        (session) => Ref.get(session.inputs),
      ),
      (inputs) => inputs.flat(),
    ),
  );
