import { describe, expect, it } from "@effect/vitest";
import type { FakeHarness } from "@caw/core/testing/fake-harness";
import { eventually, runCliCommand } from "@caw/core/testing/test-daemon";
import { HarnessEvent } from "@gloaming/caw-plugin-sdk/harness";
import { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { Effect, Fiber, Option, Queue, Ref, Stream } from "effect";
import { HttpClientRequest } from "effect/http";
import { daemon, setupWebApi } from "./testing/web-api-fixture.ts";
import { AgentSummary } from "./web-agent.ts";
import { Page } from "./workspace/page.ts";

const setup = Effect.gen(function* () {
  const api = yield* setupWebApi;
  const { json } = api;

  const createPage = (title: string) =>
    json(
      Page,
      HttpClientRequest.post("/pages").pipe(
        HttpClientRequest.bodyJsonUnsafe({ title, parentId: null }),
      ),
    );

  const presentOn = (id: string) =>
    Effect.map(json(Page, HttpClientRequest.get(`/pages/${id}`)), (page) =>
      page.present.map((agent) => agent.agentName),
    );

  const comment = (pageId: string) =>
    api.call(
      HttpClientRequest.post(`/pages/${pageId}/comments`).pipe(
        HttpClientRequest.bodyJsonUnsafe({
          anchor: { quote: "GPU", prefix: "", suffix: "" },
          text: "Which one?",
        }),
      ),
    );

  const mainAgent = json(AgentSummary, HttpClientRequest.get("/main"));

  return { ...api, createPage, presentOn, comment, mainAgent };
});

/** The Agent's first Session, once the fake Harness opened it. */
const firstSession = (harness: FakeHarness, agentId: string) =>
  Effect.gen(function* () {
    const find = Effect.map(Ref.get(harness.sessions), (all) =>
      Option.fromNullishOr(all.find((session) => session.request.agentId === agentId)),
    );

    yield* eventually(Effect.map(find, Option.isSome));

    return yield* Effect.flatMap(find, Effect.fromOption);
  });

describe("presence", () => {
  it.effect("shows the Agent answering a comment on the Page until its Turn ends", () =>
    Effect.gen(function* () {
      const { harness, call, createPage, presentOn, comment, mainAgent } = yield* setup;
      const received = yield* Ref.make("");
      const response = yield* call(HttpClientRequest.get("/workspace/stream"));

      const reader = yield* response.stream.pipe(
        Stream.decodeText,
        Stream.runForEach((chunk) => Ref.update(received, (all) => all + chunk)),
        Effect.forkChild,
      );

      yield* Ref.set(harness.manual, true);

      const page = yield* createPage("Homelab");

      yield* comment(page.id);

      const main = yield* mainAgent;
      const session = yield* firstSession(harness, main.id);

      yield* eventually(Effect.map(presentOn(page.id), (names) => names.join() === "Caw"));
      yield* Queue.offer(session.events, HarnessEvent.TurnEnded());
      yield* eventually(Effect.map(presentOn(page.id), (names) => names.length === 0));
      yield* eventually(
        Effect.map(Ref.get(received), (text) =>
          text.includes(
            `event: ChangedPresence\ndata: {"_tag":"ChangedPresence","pageId":"homelab","present":[{"agentId":"${main.id}","agentName":"Caw"}]}`,
          ),
        ),
      );
      yield* Fiber.interrupt(reader);
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );

  it.effect("shows an Agent whose tools touch a Page, in arrival order, until its Turn ends", () =>
    Effect.gen(function* () {
      const { harness, createAgent, createPage, presentOn, comment, mainAgent } = yield* setup;

      yield* Ref.set(harness.manual, true);

      const researcher = yield* createAgent("Homelab Researcher");
      const homelab = yield* createPage("Homelab");
      const gpu = yield* createPage("GPU");
      const gpuFile = yield* runCliCommand("page", ["path", gpu.id]);

      // The researcher answers comments on Homelab, and its tools read GPU meanwhile.
      yield* runCliCommand("page", ["add", "Offers"], {
        conversationId: Option.none(),
        agentId: Option.some(AgentId.make(researcher.id)),
        cwd: "/",
      });
      yield* comment("offers");

      const working = yield* firstSession(harness, researcher.id);

      yield* comment(homelab.id);

      const main = yield* mainAgent;
      const reading = yield* firstSession(harness, main.id);

      yield* Queue.offerAll(working.events, [
        HarnessEvent.ToolCall({ id: "1", name: "Read", input: { file_path: gpuFile } }),
      ]);
      yield* eventually(
        Effect.map(presentOn(gpu.id), (names) => names.join() === "Homelab Researcher"),
      );
      yield* Queue.offer(
        reading.events,
        HarnessEvent.ToolCall({
          id: "2",
          name: "Bash",
          input: { command: `caw page path ${gpu.id}` },
        }),
      );
      yield* eventually(
        Effect.map(presentOn(gpu.id), (names) => names.join() === "Homelab Researcher,Caw"),
      );
      yield* Queue.offer(working.events, HarnessEvent.TurnEnded());
      yield* eventually(Effect.map(presentOn(gpu.id), (names) => names.join() === "Caw"));
      yield* Queue.offer(reading.events, HarnessEvent.TurnEnded());
      yield* eventually(Effect.map(presentOn(gpu.id), (names) => names.length === 0));
      expect(yield* presentOn(homelab.id)).toEqual([]);
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );
});
