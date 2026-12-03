import { describe, expect, it } from "@effect/vitest";
import type { FakeHarness } from "@caw/core/testing/fake-harness";
import { eventually, runCliCommand } from "@caw/core/testing/test-daemon";
import { HarnessError, HarnessEvent } from "@gloaming/caw-plugin-sdk/harness";
import { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { Effect, Fiber, Option, Queue, Ref, Schema, Stream } from "effect";
import { HttpClientRequest } from "effect/http";
import { daemon, promptsTo, setupWebApi, writeAsAgent } from "./testing/web-api-fixture.ts";
import { AgentSummary } from "./web-agent.ts";
import { Page } from "./workspace/page.ts";
import {
  CommentAuthor,
  CommentThread,
  ThreadStatus,
  ThreadWork,
} from "./workspace/page-comment.ts";

const anchor = { quote: "a quiet GPU", prefix: "Buy ", suffix: " for the server." };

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

  const threads = (pageId: string) =>
    json(Schema.Array(CommentThread), HttpClientRequest.get(`/pages/${pageId}/comments`));

  const openThread = (pageId: string, text: string) =>
    json(
      CommentThread,
      HttpClientRequest.post(`/pages/${pageId}/comments`).pipe(
        HttpClientRequest.bodyJsonUnsafe({ anchor, text }),
      ),
    );

  const reply = (threadId: string, text: string) =>
    json(
      CommentThread,
      HttpClientRequest.post(`/comments/${threadId}/replies`).pipe(
        HttpClientRequest.bodyJsonUnsafe({ text }),
      ),
    );

  const action = (threadId: string, name: "resolve" | "reopen") =>
    json(CommentThread, HttpClientRequest.post(`/comments/${threadId}/${name}`));

  const mainAgent = json(AgentSummary, HttpClientRequest.get("/main"));

  /** The only thread on the Page once `holds` says it is done. */
  const threadWhen = (pageId: string, holds: (thread: CommentThread) => boolean) =>
    Effect.gen(function* () {
      const only = Effect.map(threads(pageId), (all) =>
        all.length === 1 ? Option.fromNullishOr(all[0]) : Option.none(),
      );

      yield* eventually(Effect.map(only, Option.exists(holds)));

      return yield* Effect.flatMap(only, Effect.fromOption);
    });

  return { ...api, createPage, threads, openThread, reply, action, mainAgent, threadWhen };
});

const isIdle = (thread: CommentThread) => ThreadWork.guards.Idle(thread.work);

/** Who wrote each comment, and what. */
const transcript = (thread: CommentThread) =>
  thread.comments.map((comment) => [
    CommentAuthor.match(comment.author, {
      Person: () => "person",
      Agent: ({ agentName }) => agentName,
    }),
    comment.text,
  ]);

/** The `index`th Session the fake Harness opened for the Agent, once it exists. */
const sessionOf = (harness: FakeHarness, agentId: string, index: number) =>
  Effect.gen(function* () {
    const ofAgent = Effect.map(Ref.get(harness.sessions), (all) =>
      all.filter((session) => session.request.agentId === agentId),
    );

    yield* eventually(Effect.map(ofAgent, (all) => all.length > index));

    const sessions = yield* ofAgent;

    return yield* Effect.fromOption(Option.fromNullishOr(sessions[index]));
  });

const endTurn = (harness: FakeHarness, agentId: string, index: number, text: string) =>
  Effect.flatMap(sessionOf(harness, agentId, index), (session) =>
    Queue.offerAll(session.events, [HarnessEvent.Text({ text }), HarnessEvent.TurnEnded()]),
  );

/** A Session of this Agent, as `caw` sees it from inside: CAW_AGENT_ID set. */
const insideAgent = (agentId: string) => ({
  conversationId: Option.none(),
  agentId: Option.some(AgentId.make(agentId)),
  cwd: "/",
});

describe("comment threads", () => {
  it.effect("the Main Agent answers a new thread, and its reply is posted as its comment", () =>
    Effect.gen(function* () {
      const { harness, createPage, openThread, threadWhen, mainAgent, call } = yield* setup;
      const received = yield* Ref.make("");
      const response = yield* call(HttpClientRequest.get("/workspace/stream"));

      const reader = yield* response.stream.pipe(
        Stream.decodeText,
        Stream.runForEach((chunk) => Ref.update(received, (all) => all + chunk)),
        Effect.forkChild,
      );

      const page = yield* createPage("Homelab");
      const opened = yield* openThread(page.id, "Which one exactly?");

      expect(opened.anchor).toEqual(anchor);
      expect(transcript(opened)).toEqual([["person", "Which one exactly?"]]);

      const answered = yield* threadWhen(page.id, (thread) => thread.comments.length === 2);
      const main = yield* mainAgent;
      const [prompt] = yield* promptsTo(harness, main.id);

      expect(transcript(answered)).toEqual([
        ["person", "Which one exactly?"],
        ["Caw", "reply 1"],
      ]);
      expect(prompt).toContain("…Buy «a quiet GPU» for the server.…");
      expect(prompt).toContain("The person: Which one exactly?");
      expect(prompt).toContain(`caw page comment assign ${opened.id} --agent <agent id>`);
      yield* eventually(
        Effect.map(Ref.get(received), (text) =>
          text.includes(
            `event: ChangedComments\ndata: {"_tag":"ChangedComments","pageId":"homelab"}`,
          ),
        ),
      );
      yield* Fiber.interrupt(reader);
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );

  it.effect("goes to the Page's Agent, a mentioned Agent, then the thread's Agent", () =>
    Effect.gen(function* () {
      const { harness, createAgent, openThread, reply, threadWhen } = yield* setup;

      const shopping = yield* createAgent("Shopping");

      yield* createAgent("Homelab Researcher");

      yield* runCliCommand("page", ["add", "Deals"], insideAgent(shopping.id));

      const opened = yield* openThread("deals", "Is this a good price?");

      yield* threadWhen("deals", (thread) => thread.comments.length === 2);
      yield* reply(opened.id, "@homelab-researcher does it fit my case?");
      yield* threadWhen("deals", (thread) => thread.comments.length === 4);
      yield* reply(opened.id, "And the power supply?");

      const done = yield* threadWhen("deals", (thread) => thread.comments.length === 6);

      expect(transcript(done).map(([author]) => author)).toEqual([
        "person",
        "Shopping",
        "person",
        "Homelab Researcher",
        "person",
        "Homelab Researcher",
      ]);
      expect((yield* promptsTo(harness, shopping.id))[0]).not.toContain("caw page comment assign");
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );

  it.effect("answers the replies sent during a Turn in one more Turn", () =>
    Effect.gen(function* () {
      const { harness, createPage, openThread, reply, threads, threadWhen, mainAgent } =
        yield* setup;

      yield* Ref.set(harness.manual, true);

      const page = yield* createPage("Homelab");
      const opened = yield* openThread(page.id, "Which one?");
      const main = yield* mainAgent;

      yield* sessionOf(harness, main.id, 0);
      yield* reply(opened.id, "Under 1500 PLN.");
      yield* reply(opened.id, "And quiet.");

      expect((yield* threads(page.id))[0]?.work).toEqual(
        ThreadWork.cases.Replying.make({ agentId: AgentId.make(main.id), agentName: "Caw" }),
      );

      yield* endTurn(harness, main.id, 0, "The RTX 4060.");
      yield* endTurn(harness, main.id, 1, "Then the RTX 4060 still.");

      const done = yield* threadWhen(
        page.id,
        (thread) => thread.comments.length === 5 && isIdle(thread),
      );

      const prompts = yield* promptsTo(harness, main.id);

      expect(transcript(done).at(-1)).toEqual(["Caw", "Then the RTX 4060 still."]);
      expect(prompts).toHaveLength(2);
      expect(prompts[1]).toContain("The person: And quiet.");
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );

  it.effect("posts nothing when the Turn fails", () =>
    Effect.gen(function* () {
      const { harness, createPage, openThread, threadWhen, mainAgent } = yield* setup;

      yield* Ref.set(harness.manual, true);

      const page = yield* createPage("Homelab");

      yield* openThread(page.id, "Which one?");

      const main = yield* mainAgent;
      const session = yield* sessionOf(harness, main.id, 0);

      yield* Queue.offer(
        session.events,
        HarnessEvent.Failed({
          error: new HarnessError({ harness: "fake", message: "overloaded", cause: undefined }),
        }),
      );

      const done = yield* threadWhen(page.id, isIdle);

      expect(transcript(done)).toEqual([["person", "Which one?"]]);
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );

  it.effect("posts the answer of the Agent the Main Agent handed the thread to", () =>
    Effect.gen(function* () {
      const { harness, createAgent, createPage, openThread, threadWhen, mainAgent } = yield* setup;

      yield* Ref.set(harness.manual, true);

      const researcher = yield* createAgent("Homelab Researcher");
      const page = yield* createPage("Homelab");
      const opened = yield* openThread(page.id, "Which GPU fits?");
      const main = yield* mainAgent;

      yield* sessionOf(harness, main.id, 0);

      expect(
        yield* runCliCommand("page", ["comment", "assign", opened.id, "--agent", researcher.id]),
      ).toBe(`Handed ${opened.id} to Homelab Researcher. It answers in the background.`);

      yield* endTurn(harness, main.id, 0, "I handed it to the researcher.");
      yield* endTurn(harness, researcher.id, 0, "The RTX 4060 fits.");

      const done = yield* threadWhen(
        page.id,
        (thread) => thread.comments.length === 2 && isIdle(thread),
      );

      expect(transcript(done)).toEqual([
        ["person", "Which GPU fits?"],
        ["Homelab Researcher", "The RTX 4060 fits."],
      ]);
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );

  it.effect("resolves and reopens a thread, and a reply reopens it", () =>
    Effect.gen(function* () {
      const { harness, createPage, openThread, reply, action, call } = yield* setup;

      yield* Ref.set(harness.manual, true);

      const page = yield* createPage("Homelab");
      const opened = yield* openThread(page.id, "Done?");
      const resolved = yield* action(opened.id, "resolve");
      const again = yield* action(opened.id, "resolve");

      expect(ThreadStatus.guards.Resolved(resolved.status)).toBe(true);
      expect(again.status).toEqual(resolved.status);
      expect((yield* action(opened.id, "reopen")).status).toEqual(ThreadStatus.cases.Open.make({}));
      expect((yield* action(opened.id, "reopen")).status).toEqual(ThreadStatus.cases.Open.make({}));

      yield* action(opened.id, "resolve");

      expect((yield* reply(opened.id, "One more thing.")).status).toEqual(
        ThreadStatus.cases.Open.make({}),
      );

      const status = (request: HttpClientRequest.HttpClientRequest) =>
        Effect.map(call(request), (response) => response.status);

      expect(yield* status(HttpClientRequest.get("/pages/missing/comments"))).toBe(404);
      expect(
        yield* status(
          HttpClientRequest.post("/pages/missing/comments").pipe(
            HttpClientRequest.bodyJsonUnsafe({ anchor, text: "x" }),
          ),
        ),
      ).toBe(404);
      expect(
        yield* status(
          HttpClientRequest.post("/comments/missing/replies").pipe(
            HttpClientRequest.bodyJsonUnsafe({ text: "x" }),
          ),
        ),
      ).toBe(404);
      expect(yield* status(HttpClientRequest.post("/comments/missing/resolve"))).toBe(404);
      expect(
        yield* status(
          HttpClientRequest.post(`/pages/${page.id}/comments`).pipe(
            HttpClientRequest.bodyJsonUnsafe({ anchor, text: "" }),
          ),
        ),
      ).toBe(400);
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );

  it.effect("lets an Agent ask about a passage from the CLI, without starting a Turn", () =>
    Effect.gen(function* () {
      const { harness, createAgent, createPage, threads } = yield* setup;

      const researcher = yield* createAgent("Homelab Researcher");
      const page = yield* createPage("Homelab");

      yield* writeAsAgent(page.id, "# Homelab\n\nBuy a quiet GPU for the server.\n");

      const added = yield* runCliCommand(
        "page",
        ["comment", "add", page.id, "--quote", "quiet GPU", "Under which budget?"],
        insideAgent(researcher.id),
      );

      const [thread] = yield* threads(page.id);

      expect(added).toBe(`Added thread ${thread?.id} on homelab.`);
      expect(thread?.anchor).toEqual({
        quote: "quiet GPU",
        prefix: "# Homelab\n\nBuy a ",
        suffix: " for the server.\n",
      });
      expect(yield* runCliCommand("page", ["comment", "list", page.id])).toBe(
        `${thread?.id}  open  on "quiet GPU"\n  Homelab Researcher: Under which budget?`,
      );
      expect(yield* Ref.get(harness.sessions)).toEqual([]);

      const outside = yield* Effect.flip(
        runCliCommand("page", ["comment", "add", page.id, "--quote", "x", "y"]),
      );

      expect(outside.message).toContain("CAW_AGENT_ID");
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );
});
