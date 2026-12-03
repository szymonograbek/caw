import * as Fs from "node:fs/promises";
import { describe, expect, it } from "@effect/vitest";
import { eventually, runCliCommand } from "@caw/core/testing/test-daemon";
import { Effect, Fiber, Ref, Schema, Stream } from "effect";
import { HttpClientRequest } from "effect/http";
import { daemon, setupWebApi, writeAsAgent } from "./testing/web-api-fixture.ts";
import { DiscardOutcome, Page, PageEntry } from "./workspace/page.ts";
import { CommentThread } from "./workspace/page-comment.ts";

const untouched = "# Untitled\n\n";

const gone = DiscardOutcome.cases.Gone.make({});

const kept = DiscardOutcome.cases.Kept.make({});

const setup = Effect.gen(function* () {
  const api = yield* setupWebApi;
  const { json } = api;

  const createPage = (title: string, parentId: string | null = null) =>
    json(
      Page,
      HttpClientRequest.post("/pages").pipe(HttpClientRequest.bodyJsonUnsafe({ title, parentId })),
    );

  const discard = (id: string, expected = untouched) =>
    json(
      DiscardOutcome,
      HttpClientRequest.post(`/pages/${id}/discard`).pipe(
        HttpClientRequest.bodyJsonUnsafe({ expected }),
      ),
    );

  const pageIds = Effect.map(
    json(Schema.Array(PageEntry), HttpClientRequest.get("/pages")),
    (pages) => pages.map((page) => page.id),
  );

  const openThread = (pageId: string) =>
    json(
      CommentThread,
      HttpClientRequest.post(`/pages/${pageId}/comments`).pipe(
        HttpClientRequest.bodyJsonUnsafe({
          anchor: { quote: "Untitled", prefix: "", suffix: "" },
          text: "What goes here?",
        }),
      ),
    );

  return { ...api, createPage, discard, pageIds, openThread };
});

const exists = (path: string) =>
  Effect.promise(() =>
    Fs.access(path).then(
      () => true,
      () => false,
    ),
  );

describe("discarding an untouched Page", () => {
  it.effect("removes the Page and its file while its content is what it expected", () =>
    Effect.gen(function* () {
      const { createPage, discard, pageIds } = yield* setup;
      const page = yield* createPage("Untitled");
      const path = yield* runCliCommand("page", ["path", page.id]);

      expect(yield* discard(page.id)).toEqual(gone);
      expect(yield* pageIds).toEqual([]);
      expect(yield* exists(path)).toBe(false);
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );

  it.effect("keeps a Page whose content changed, such as by an Agent", () =>
    Effect.gen(function* () {
      const { createPage, discard, pageIds } = yield* setup;
      const page = yield* createPage("Untitled");

      yield* writeAsAgent(page.id, `${untouched}Three hotels.\n`);

      expect(yield* discard(page.id)).toEqual(kept);
      expect(yield* pageIds).toEqual([page.id]);
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );

  it.effect(
    "keeps a Page with a subpage, and removes the subpage's folder with its last Page",
    () =>
      Effect.gen(function* () {
        const { createPage, discard, pageIds } = yield* setup;
        const parent = yield* createPage("Untitled");
        const child = yield* createPage("Untitled", parent.id);
        const childPath = yield* runCliCommand("page", ["path", child.id]);

        expect(yield* discard(parent.id)).toEqual(kept);
        expect(yield* discard(child.id)).toEqual(gone);
        expect(yield* exists(childPath.slice(0, childPath.lastIndexOf("/")))).toBe(false);
        expect(yield* discard(parent.id)).toEqual(gone);
        expect(yield* pageIds).toEqual([]);
      }).pipe(Effect.provide(daemon), Effect.scoped),
  );

  it.effect("keeps a Page with a comment thread", () =>
    Effect.gen(function* () {
      const { createPage, discard, pageIds, openThread } = yield* setup;
      const page = yield* createPage("Untitled");

      yield* openThread(page.id);

      expect(yield* discard(page.id)).toEqual(kept);
      expect(yield* pageIds).toEqual([page.id]);
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );

  it.effect("answers Gone again for a Page that is already gone", () =>
    Effect.gen(function* () {
      const { createPage, discard } = yield* setup;
      const page = yield* createPage("Untitled");

      expect(yield* discard(page.id)).toEqual(gone);
      expect(yield* discard(page.id)).toEqual(gone);
      expect(yield* discard("never-was")).toEqual(gone);
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );

  it.effect("tells the workspace stream that the Pages changed", () =>
    Effect.gen(function* () {
      const { call, createPage, discard } = yield* setup;
      const received = yield* Ref.make("");
      const response = yield* call(HttpClientRequest.get("/workspace/stream"));

      const reader = yield* response.stream.pipe(
        Stream.decodeText,
        Stream.runForEach((chunk) => Ref.update(received, (all) => all + chunk)),
        Effect.forkChild,
      );

      const page = yield* createPage("Untitled");

      // The stream subscribes once its body is read, so rewrite the Page until its event arrives.
      // Events come in the order of the file changes, so anything from creating it is in by then.
      yield* eventually(
        Effect.gen(function* () {
          yield* writeAsAgent(page.id, untouched);

          return (yield* Ref.get(received)).includes(`"pageId":"${page.id}"`);
        }),
      );

      const before = (yield* Ref.get(received)).length;

      expect(yield* discard(page.id)).toEqual(gone);
      yield* eventually(
        Effect.map(Ref.get(received), (text) =>
          text.slice(before).includes(`event: ChangedPages\ndata: {"_tag":"ChangedPages"}`),
        ),
      );
      yield* Fiber.interrupt(reader);
    }).pipe(Effect.provide(daemon), Effect.scoped),
  );
});
