import { Effect, Layer } from "effect";
import { HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http";
import { CawApi } from "../services/CawApi.ts";

export const answeringCawApi = (status: number, body: string) =>
  CawApi.layer.pipe(
    Layer.provide(
      Layer.succeed(
        HttpClient.HttpClient,
        HttpClient.make((request) =>
          Effect.succeed(HttpClientResponse.fromWeb(request, new Response(body, { status }))),
        ).pipe(HttpClient.mapRequest(HttpClientRequest.prependUrl("http://caw.test"))),
      ),
    ),
  );
