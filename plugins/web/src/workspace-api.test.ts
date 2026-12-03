import * as Fs from "node:fs/promises";
import { describe, expect, it } from "@effect/vitest";
import type { FakeHarness } from "@caw/core/testing/fake-harness";
import { eventually, runCliCommand } from "@caw/core/testing/test-daemon";
import { HarnessEvent } from "@gloaming/caw-plugin-sdk/harness";
import { Effect, Fiber, Option, Predicate, Queue, Ref, Schema, Stream } from "effect";
import { HttpClientRequest } from "effect/http";
import { TestClock } from "effect/testing";
import { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { DashboardView, Text } from "./dashboard/dashboard-node.ts";
import { daemon, promptsTo, setupWebApi, writeAsAgent } from "./testing/web-api-fixture.ts";
import { AgentSummary } from "./web-agent.ts";
import { Page, PageEntry, PageWork } from "./workspace/page.ts";

/** The web API plus helpers for Pages, the Dashboard and what the fake Harness was asked. */
const setup = Effect.gen(function* () {
  const api = yield* setupWebApi;
  const { json, call } = api;

  const createPage = (title: string, parentId: string | null = null) =>
    json(
      Page,
      HttpClientRequest.post("/pages").pipe(HttpClientRequest.bodyJsonUnsafe({ title, parentId })),
    );

  const savePage = (id: string, base: string, text: string) =>
    json(
      Page,
      HttpClientRequest.put(`/pages/${id}`).pipe(HttpClientRequest.bodyJsonUnsafe({ base, text })),
    );

  const readPage = (id: string) => json(Page, HttpClientRequest.get(`/pages/${id}`));

  /** `POST /pages` for a web draft: `text`, edited from `base`, under the key `draft`. */
  const createDraft = (draft: string, content: { base: string; text: string }) =>
    json(
      Page,
      HttpClientRequest.post("/pages").pipe(
        HttpClientRequest.bodyJsonUnsafe({ title: "Untitled", parentId: null, content, draft }),
      ),
    );

  const listPages = json(Schema.Array(PageEntry), HttpClientRequest.get("/pages"));

  const agents = json(Schema.Array(AgentSummary), HttpClientRequest.get("/agents"));

  const mainAgent = json(AgentSummary, HttpClientRequest.get("/main"));

  const isIdle = (id: string) =>
    Effect.map(readPage(id), (read) => Predicate.isTagged(read.work, "Idle"));

  return {
    ...api,
    isIdle,
    call,
    createPage,
    createDraft,
    savePage,
    readPage,
    listPages,
    agents,
    mainAgent,
  };
});

const allPrompts = (harness: FakeHarness) =>
  Effect.flatMap(Ref.get(harness.sessions), (sessions) =>
    Effect.map(
      Effect.forEach(sessions, (session) => Ref.get(session.inputs)),
      (inputs) => inputs.flat(),
    ),
  );

/** Lets fibers the clock just woke run, on the real clock. */
const settle = TestClock.withLive(Effect.sleep("100 millis"));

describe("web workspace", () => {
  it.effect("creates Pages and lists subpages under their parent", () =>
    Effect.gen(function* () {
      const { createPage, readPage, listPages, call } = yield* setup;

      const homelab = yield* createPage("Homelab PC research");
      const gpu = yield* createPage("GPU", homelab.id);
      const again = yield* createPage("Homelab PC research");

      yield* createPage("Alpha");

      expect(homelab).toMatchObject({
        id: "homelab-pc-research",
        title: "Homelab PC research",
        content: "# Homelab PC research\n\n",
        work: PageWork.cases.Idle.make({}),
      });
      expect(again.id).toBe("homelab-pc-research-2");
      expect((yield* readPage(gpu.id)).parentId).toEqual(Option.some(homelab.id));
      expect((yield* listPages).map((page) => page.id)).toEqual([
        "alpha",
        "homelab-pc-research",
        "gpu",
        "homelab-pc-research-2",
      ]);
      expect((yield* call(HttpClientRequest.get("/pages/missing"))).status).toBe(404);
      expect(
        (yield* call(
          HttpClientRequest.put("/pages/missing").pipe(
            HttpClientRequest.bodyJsonUnsafe({ base: "", text: "x" }),
          ),
        )).status,
      ).toBe(404);
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );

  it.effect("never gives a Page the id the web app keeps for an unnamed Page", () =>
    Effect.gen(function* () {
      const { createPage, call } = yield* setup;

      const page = yield* createPage("New");

      expect(page).toMatchObject({ id: "new-2", title: "New" });
      // `new` is not a Page id at all, like any other path that is not a slug.
      expect((yield* call(HttpClientRequest.get("/pages/new"))).status).toBe(400);
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );

  it.effect("creates a Page with its content in one request, titled by its heading", () =>
    Effect.gen(function* () {
      const { call, json, readPage, listPages } = yield* setup;

      const create = (content: string) =>
        json(
          Page,
          HttpClientRequest.post("/pages").pipe(
            HttpClientRequest.bodyJsonUnsafe({
              title: "Untitled",
              parentId: null,
              content: { base: content, text: content },
            }),
          ),
        );

      const homelab = yield* create("# Homelab\n\nFind a GPU.\n");
      const untitled = yield* create("Find a case.\n");

      expect(homelab).toMatchObject({
        id: "homelab",
        title: "Homelab",
        content: "# Homelab\n\nFind a GPU.\n",
      });
      expect(untitled).toMatchObject({
        id: "untitled",
        title: "Untitled",
        content: "# Untitled\n\nFind a case.\n",
      });
      expect((yield* readPage("homelab")).content).toBe("# Homelab\n\nFind a GPU.\n");
      expect((yield* listPages).map((page) => page.title)).toEqual(["Homelab", "Untitled"]);
      expect(
        (yield* call(
          HttpClientRequest.post("/pages").pipe(
            HttpClientRequest.bodyJsonUnsafe({
              title: "GPU",
              parentId: "missing",
              content: { base: "# GPU\n\n", text: "# GPU\n\n" },
            }),
          ),
        )).status,
      ).toBe(404);
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );

  it.effect("creates one Page for a draft however many requests name it, in any order", () =>
    Effect.gen(function* () {
      const { createDraft, listPages } = yield* setup;
      const named = "# Homelab\n\n";
      const typed = "# Homelab\n\nFind a GPU.\n";

      // The create sent when the person named the draft, then the one sent as the tab closed
      // with what they typed since.
      const first = yield* createDraft("draftone1", { base: named, text: named });
      const again = yield* createDraft("draftone1", { base: named, text: typed });
      const repeated = yield* createDraft("draftone1", { base: named, text: typed });

      expect(first).toMatchObject({ id: "homelab", content: named });
      expect(again).toMatchObject({ id: "homelab", content: typed });
      expect(repeated).toMatchObject({ id: "homelab", content: typed });

      // The tab's request may arrive first: the earlier one then changes nothing.
      const late = yield* createDraft("drafttwo2", { base: named, text: typed });
      const early = yield* createDraft("drafttwo2", { base: named, text: named });

      expect(late).toMatchObject({ id: "homelab-2", content: typed });
      expect(early).toMatchObject({ id: "homelab-2", content: typed });

      const racing = yield* Effect.all(
        [
          createDraft("draftthree3", { base: named, text: named }),
          createDraft("draftthree3", { base: named, text: named }),
          createDraft("draftthree3", { base: named, text: typed }),
        ],
        { concurrency: "unbounded" },
      );

      expect(new Set(racing.map((page) => page.id))).toEqual(new Set(["homelab-3"]));
      expect((yield* listPages).map((page) => page.id)).toEqual([
        "homelab",
        "homelab-2",
        "homelab-3",
      ]);
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );

  it.effect("finds the Page a draft became, and creates it again once that Page is gone", () =>
    Effect.gen(function* () {
      const { createDraft, call, json } = yield* setup;
      const content = { base: "# Homelab\n\n", text: "# Homelab\n\n" };

      expect((yield* call(HttpClientRequest.get("/drafts/draftfour4"))).status).toBe(404);
      expect((yield* call(HttpClientRequest.get("/drafts/Not-A-Key"))).status).toBe(400);

      const created = yield* createDraft("draftfour4", content);
      const found = yield* json(Page, HttpClientRequest.get("/drafts/draftfour4"));

      expect(found).toMatchObject({ id: created.id, content: content.text });

      const file = yield* runCliCommand("page", ["path", created.id]);

      yield* Effect.promise(() => Fs.rm(file));

      expect((yield* call(HttpClientRequest.get("/drafts/draftfour4"))).status).toBe(404);

      const recreated = yield* createDraft("draftfour4", content);

      expect(recreated).toMatchObject({ id: "homelab", content: content.text });
      expect((yield* call(HttpClientRequest.get(`/pages/${recreated.id}`))).status).toBe(200);
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );

  it.effect("adds Pages and subpages from the CLI", () =>
    Effect.gen(function* () {
      const { listPages } = yield* setup;

      const added = yield* runCliCommand("page", ["add", "Homelab PC offers"]);
      const sub = yield* runCliCommand("page", ["add", "GPU", "--parent", "homelab-pc-offers"]);
      const path = yield* runCliCommand("page", ["path", "gpu"]);

      expect(added).toMatch(
        /^id {4}homelab-pc-offers\npath {2}\/.+\/pages\/homelab-pc-offers\.md$/,
      );
      expect(sub).toBe(`id    gpu\npath  ${path}`);
      expect(path).toMatch(/\/pages\/homelab-pc-offers\/gpu\.md$/);
      expect((yield* listPages).map((page) => [page.id, Option.getOrNull(page.parentId)])).toEqual([
        ["homelab-pc-offers", null],
        ["gpu", "homelab-pc-offers"],
      ]);
      expect(
        (yield* Effect.flip(runCliCommand("page", ["add", "X", "--parent", "missing"]))).message,
      ).toBe("No page missing. Run `caw page list`.");
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );

  it.effect("applies a save from a stale base on top of what an Agent wrote", () =>
    Effect.gen(function* () {
      const { createPage, savePage, readPage } = yield* setup;

      const page = yield* createPage("Trip");

      yield* writeAsAgent(page.id, `${page.content}## Findings\n\nThree hotels.\n`);

      const saved = yield* savePage(page.id, page.content, `${page.content}Find a quiet hotel.\n`);

      expect(saved.content).toBe("# Trip\n\nFind a quiet hotel.\n## Findings\n\nThree hotels.\n");
      expect((yield* readPage(page.id)).content).toBe(saved.content);
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );

  it.effect("hands a Page to the Agent the person mentions, without the Main Agent", () =>
    Effect.gen(function* () {
      const { harness, createAgent, createPage, savePage, agents, isIdle } = yield* setup;

      const shopping = yield* createAgent("Shopping");
      const page = yield* createPage("iPad");

      yield* savePage(
        page.id,
        page.content,
        `${page.content}Let's find the best deal for this iPad @shopping\n`,
      );
      yield* TestClock.adjust("20 seconds");
      yield* eventually(
        Effect.map(promptsTo(harness, shopping.id), (prompts) => prompts.length > 0),
      );

      const [prompt] = yield* promptsTo(harness, shopping.id);

      expect(prompt).toContain("Let's find the best deal for this iPad @shopping");
      expect(prompt).toContain("Brief: The person mentioned you (@shopping)");
      expect(prompt).toContain(`caw page add "<title>" --parent ${page.id}`);
      expect(prompt).toMatch(/caw schedule add .*--conversation \S+ --prompt/);
      expect((yield* agents).map((agent) => agent.name)).toEqual(["Shopping"]);
      yield* eventually(isIdle(page.id));
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );

  it.effect("reviews once the person stops saving, and then only what is new", () =>
    Effect.gen(function* () {
      const { harness, createPage, savePage, mainAgent, agents, isIdle } = yield* setup;

      const page = yield* createPage("Homelab");
      const first = `${page.content}Research a quiet GPU under 2000 PLN.\n`;

      yield* savePage(page.id, page.content, first);
      yield* TestClock.adjust("15 seconds");
      yield* savePage(page.id, first, first);
      yield* TestClock.adjust("15 seconds");
      yield* settle;

      expect(yield* allPrompts(harness)).toEqual([]);

      yield* TestClock.adjust("5 seconds");
      yield* eventually(Effect.map(allPrompts(harness), (prompts) => prompts.length === 1));
      yield* eventually(isIdle(page.id));

      const main = yield* mainAgent;
      const [triage] = yield* promptsTo(harness, main.id);

      expect(triage).toContain("Research a quiet GPU under 2000 PLN.");
      expect(triage).toContain(`caw page assign ${page.id}`);

      yield* savePage(page.id, first, `${first}Also a case.\n`);
      yield* TestClock.adjust("20 seconds");
      yield* eventually(Effect.map(promptsTo(harness, main.id), (prompts) => prompts.length === 2));

      const second = (yield* promptsTo(harness, main.id))[1];

      expect(second).toContain("Also a case.");
      expect(second).not.toContain("Research a quiet GPU");
      expect((yield* agents).filter((agent) => agent.name === "Caw")).toEqual([main]);
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );

  it.effect("lists each Agent's description for the Main Agent, which has one of its own", () =>
    Effect.gen(function* () {
      const { harness, createAgent, createPage, savePage, mainAgent } = yield* setup;

      const shopping = yield* createAgent("Shopping", {
        description: "Finds the best deals on things the person wants to buy",
      });

      const helper = yield* createAgent("Helper");
      const page = yield* createPage("iPad");

      yield* savePage(page.id, page.content, `${page.content}Find a cheap iPad.\n`);
      yield* TestClock.adjust("20 seconds");

      const main = yield* mainAgent;

      yield* eventually(Effect.map(promptsTo(harness, main.id), (prompts) => prompts.length === 1));

      const [triage] = yield* promptsTo(harness, main.id);

      expect(triage).toContain(
        `- ${shopping.id}  Shopping  @shopping  Finds the best deals on things the person wants to buy`,
      );
      expect(triage).toContain(`- ${helper.id}  Helper  @helper  (no description)`);
      expect(triage).toContain("--description");
      expect(triage).not.toContain("../");
      expect(Option.isSome(main.description)).toBe(true);
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );

  it.effect("creates the Main Agent once, however many ask at once", () =>
    Effect.gen(function* () {
      const { mainAgent, agents } = yield* setup;

      const answers = yield* Effect.all(
        Array.from({ length: 5 }, () => mainAgent),
        {
          concurrency: "unbounded",
        },
      );

      expect(new Set(answers.map((agent) => agent.id)).size).toBe(1);
      expect((yield* agents).map((agent) => agent.name)).toEqual(["Caw"]);
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );

  it.effect("refuses a second assignment while an Agent works on the Page", () =>
    Effect.gen(function* () {
      const { harness, createAgent, createPage, listPages } = yield* setup;

      yield* Ref.set(harness.manual, true);

      const researcher = yield* createAgent("Homelab Researcher");
      const page = yield* createPage("Homelab");

      const assign = runCliCommand("page", ["assign", page.id, "--agent", researcher.id]);

      expect(yield* assign).toContain("Assigned");
      expect((yield* listPages)[0]?.work).toEqual(
        PageWork.cases.Working.make({
          agentId: AgentId.make(researcher.id),
          agentName: "Homelab Researcher",
        }),
      );
      expect((yield* Effect.flip(assign)).message).toContain(
        "Homelab Researcher is already working",
      );
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );

  it.effect("reviews what the person typed while an Agent worked, and not the Agent's text", () =>
    Effect.gen(function* () {
      const { harness, createAgent, createPage, savePage, mainAgent } = yield* setup;

      yield* Ref.set(harness.manual, true);

      const researcher = yield* createAgent("Homelab Researcher");
      const page = yield* createPage("Homelab");

      yield* runCliCommand("page", ["assign", page.id, "--agent", researcher.id]);
      yield* writeAsAgent(page.id, `${page.content}## Findings\n\nTwo GPUs fit.\n`);
      yield* savePage(page.id, page.content, `${page.content}Also check prices.\n`);
      yield* TestClock.adjust("20 seconds");
      yield* settle;

      const main = yield* mainAgent;

      expect(yield* promptsTo(harness, main.id)).toEqual([]);

      const sessions = yield* Ref.get(harness.sessions);

      const work = yield* Effect.fromOption(
        Option.fromNullishOr(sessions.find((session) => session.request.agentId === researcher.id)),
      );

      yield* Queue.offer(work.events, HarnessEvent.TurnEnded());
      yield* eventually(Effect.map(promptsTo(harness, main.id), (prompts) => prompts.length === 1));

      const [triage] = yield* promptsTo(harness, main.id);

      expect(triage).toContain("Also check prices.");
      expect(triage).not.toContain("Two GPUs fit.");
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );

  it.effect("leaves out what an Agent wrote outside Page work between the person's saves", () =>
    Effect.gen(function* () {
      const { harness, createPage, savePage, mainAgent } = yield* setup;

      const page = yield* createPage("Homelab");
      const first = `${page.content}Find a quiet GPU.\n`;

      yield* savePage(page.id, page.content, first);

      const tracked = `${first}## Offers\n\nRTX 4060 for 1100 PLN.\n`;

      yield* writeAsAgent(page.id, tracked);
      yield* savePage(
        page.id,
        tracked,
        `${first}Also a case.\n## Offers\n\nRTX 4060 for 1100 PLN.\n`,
      );
      yield* TestClock.adjust("20 seconds");

      const main = yield* mainAgent;

      yield* eventually(Effect.map(promptsTo(harness, main.id), (prompts) => prompts.length === 1));

      const [triage] = yield* promptsTo(harness, main.id);

      expect(triage).toContain("Find a quiet GPU.\nAlso a case.");
      expect(triage).not.toContain("RTX 4060");
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );

  it.effect("streams Page changes made on disk by anyone", () =>
    Effect.gen(function* () {
      const { call, createPage } = yield* setup;
      const received = yield* Ref.make("");
      const response = yield* call(HttpClientRequest.get("/workspace/stream"));

      const reader = yield* response.stream.pipe(
        Stream.decodeText,
        Stream.runForEach((chunk) => Ref.update(received, (all) => all + chunk)),
        Effect.forkChild,
      );

      const page = yield* createPage("Notes");

      // The stream subscribes once its body is read, so keep writing until an event arrives.
      yield* eventually(
        Effect.gen(function* () {
          yield* writeAsAgent(page.id, "# Notes\n\nAn Agent wrote this.\n");

          const text = yield* Ref.get(received);

          return text.includes(`event: ChangedPage\ndata: {"_tag":"ChangedPage","pageId":"notes"}`);
        }),
      );
      // The server waits for open requests when it stops, so the client hangs up first.
      yield* Fiber.interrupt(reader);
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );

  it.effect("streams that an Agent was added, so the sidebar can list it", () =>
    Effect.gen(function* () {
      const { call, createAgent } = yield* setup;
      const received = yield* Ref.make("");
      const response = yield* call(HttpClientRequest.get("/workspace/stream"));

      const reader = yield* response.stream.pipe(
        Stream.decodeText,
        Stream.runForEach((chunk) => Ref.update(received, (all) => all + chunk)),
        Effect.forkChild,
      );

      // The stream subscribes once its body is read, so keep adding until an event arrives.
      yield* eventually(
        Effect.gen(function* () {
          yield* createAgent("Shopping");

          const text = yield* Ref.get(received);

          return text.includes(`event: ChangedAgents\ndata: {"_tag":"ChangedAgents"}`);
        }),
      );
      yield* Fiber.interrupt(reader);
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );

  it.effect("serves the Dashboard file as a tree, and checks it", () =>
    Effect.gen(function* () {
      const { json } = yield* setup;
      const dashboard = json(DashboardView, HttpClientRequest.get("/dashboard"));
      const path = yield* runCliCommand("dashboard", ["path"]);

      expect(yield* dashboard).toEqual(DashboardView.cases.Empty.make({}));

      yield* Effect.promise(() => Fs.writeFile(path, `root = Dashboard("Home", [Text("Hi")])`));

      expect(yield* dashboard).toEqual(
        DashboardView.cases.Ready.make({
          dashboard: { title: "Home", children: [Text.make({ markdown: "Hi" })] },
          problems: [],
        }),
      );
      expect(yield* runCliCommand("dashboard", ["check"])).toBe("ok");

      yield* Effect.promise(() => Fs.writeFile(path, `root = Dashboard("Home", [Chart(1)])`));

      expect((yield* Effect.flip(runCliCommand("dashboard", ["check"]))).message).toContain(
        "Chart",
      );
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );
});
