import type { Agent } from "@gloaming/caw-plugin-sdk/agent";
import type { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import type { HarnessError } from "@gloaming/caw-plugin-sdk/harness";
import type { AgentNotFound } from "@gloaming/caw-plugin-sdk/plugin";
import { Caw, PluginContext } from "@gloaming/caw-plugin-sdk/plugin";
import type { Duration } from "effect";
import {
  Array as Arr,
  Context,
  Effect,
  FiberMap,
  FiberSet,
  Layer,
  Option,
  Predicate,
  PubSub,
  Ref,
  Schema,
  Stream,
} from "effect";
import { MainAgent } from "../main-agent.ts";
import type { PageEdit, PageId } from "./page.ts";
import { PageWork, WorkspaceEvent } from "./page.ts";
import type { DeskEntry } from "./page-desk.ts";
import { assigned, idle, reviewDue, saved, withoutSaves } from "./page-desk.ts";
import { handleOf, newMentions } from "./page-mentions.ts";
import type { PageInTurn } from "./page-prompts.ts";
import { mentionBrief, triagePrompt, workPrompt } from "./page-prompts.ts";
import { changedLines } from "./page-rebase.ts";
import type { PageNotFound, StoredPage } from "./page-store.ts";
import { PageStore } from "./page-store.ts";

/** Another Agent is already working on the Page. */
export class PageBusy extends Schema.TaggedError<PageBusy, { readonly brand: unique symbol }>()(
  "PageBusy",
  { pageId: Schema.String, agentName: Schema.String },
) {}

/** One Agent's part of a Page's work. */
interface Assignment {
  readonly agent: Agent;
  readonly brief: string;
}

const reviewedKey = (id: PageId) => `reviewed:${id}`;

const working = (agent: Agent) =>
  PageWork.cases.Working.make({ agentId: agent.id, agentName: agent.name });

/**
 * Page review and the work it starts. Each save by the person restarts the
 * Page's timer; when the person has not saved for the delay, the review reads
 * what they wrote since the last review. Mentioned Agents get the Page
 * directly; otherwise the Main Agent decides in a Background Turn and assigns
 * it with `caw page assign`. One Agent works on a Page at a time.
 */
export class PageReview extends Context.Service<
  PageReview,
  {
    readonly workOf: (id: PageId) => Effect.Effect<PageWork>;
    /** Saves the person's edit (see `PageStore.save`) and restarts the Page's review timer. */
    readonly save: (id: PageId, edit: PageEdit) => Effect.Effect<StoredPage, PageNotFound>;
    /**
     * Hands the Page to an Agent and returns at once; the Agent works in a
     * Background Turn. Fails while another Agent works on the Page.
     */
    readonly assign: (
      id: PageId,
      agentId: AgentId,
      brief: string,
    ) => Effect.Effect<void, PageNotFound | AgentNotFound | PageBusy>;
    /** `ChangedWork` whenever someone starts or stops working on a Page. */
    readonly changes: Stream.Stream<WorkspaceEvent>;
  }
>()("@caw/plugin-web/PageReview") {
  /** `delay` is how long the person must stop saving before the review runs. */
  static readonly layer = (delay: Duration.Input) =>
    Layer.effect(
      PageReview,
      Effect.gen(function* () {
        const caw = yield* Caw;
        const plugin = yield* PluginContext;
        const store = yield* PageStore;
        const mainAgent = yield* MainAgent;
        const desk = yield* Ref.make<ReadonlyMap<PageId, DeskEntry>>(new Map());
        const feed = yield* PubSub.unbounded<WorkspaceEvent>();
        const timers = yield* FiberMap.make<PageId>();
        const jobs = yield* FiberSet.make<void>();

        /** Changes one Page's entry and announces a change of work. */
        const update = <A>(id: PageId, change: (entry: DeskEntry) => readonly [A, DeskEntry]) =>
          Effect.gen(function* () {
            const [result, before, after] = yield* Ref.modify(desk, (all) => {
              const entry = all.get(id) ?? idle;
              const [value, next] = change(entry);

              return [[value, entry, next] as const, new Map(all).set(id, next)];
            });

            if (before.work !== after.work) {
              yield* PubSub.publish(
                feed,
                WorkspaceEvent.cases.ChangedWork.make({ pageId: id, work: after.work }),
              );
            }

            return result;
          });

        const workOf = (id: PageId) =>
          Effect.map(Ref.get(desk), (all) => (all.get(id) ?? idle).work);

        /** The Page with what the person wrote since its last review: the whole Page the first time. */
        const pageSinceReview = Effect.fn("PageReview.pageSinceReview")(function* (id: PageId) {
          const page = yield* store.read(id);
          const path = yield* store.pathOf(id);
          const reviewed = yield* plugin.get(reviewedKey(id), Schema.String);

          const newText = Option.match(reviewed, {
            onNone: () => page.content,
            onSome: (before) => changedLines(before, page.content),
          });

          return {
            page: { id, title: page.title, path, newText } satisfies PageInTurn,
            reviewed: Option.getOrElse(reviewed, () => ""),
          };
        });

        /**
         * Ends the Page's busy period when `ends` holds. After work that went
         * well, the Page minus the person's saves since it became busy is
         * recorded as reviewed, so the Agents' writing is never reviewed and
         * the person's newer words are. A review that came due meanwhile runs now.
         */
        const finish = Effect.fn("PageReview.finish")(function* (
          id: PageId,
          ends: (entry: DeskEntry) => boolean,
          succeeded: boolean,
        ) {
          const ended = yield* update(id, (entry) =>
            ends(entry) ? [Option.some(entry), idle] : [Option.none(), entry],
          );

          if (Option.isNone(ended)) {
            return;
          }

          if (succeeded) {
            const page = yield* store.read(id);

            yield* plugin.set(
              reviewedKey(id),
              Schema.String,
              withoutSaves(page.content, ended.value.saves),
            );
          }

          if (ended.value.reviewOwed) {
            yield* FiberSet.run(jobs, review(id));
          }
        });

        /** Runs each Agent's Turn in order, then ends the busy period. */
        const work = Effect.fn("PageReview.work")(function* (
          page: PageInTurn,
          assignments: Arr.NonEmptyReadonlyArray<Assignment>,
        ) {
          let succeeded = true;

          for (const [index, { agent, brief }] of assignments.entries()) {
            if (index > 0) {
              yield* update(page.id, (entry) => [undefined, { ...entry, work: working(agent) }]);
            }

            succeeded = yield* settle(caw.runBackgroundTurn(agent.id, workPrompt(page, brief)), {
              pageId: page.id,
              agentId: agent.id,
            });

            if (!succeeded) {
              break;
            }
          }

          yield* finish(page.id, () => true, succeeded);
        });

        const assign = Effect.fn("PageReview.assign")(function* (
          id: PageId,
          agentId: AgentId,
          brief: string,
        ) {
          const agent = yield* caw.agent(agentId);
          const { page } = yield* pageSinceReview(id);
          const busyWith = yield* update(id, (entry) => assigned(entry, working(agent)));

          yield* Option.match(busyWith, {
            onSome: (agentName) => Effect.fail(new PageBusy({ pageId: id, agentName })),
            onNone: () => FiberSet.run(jobs, work(page, [{ agent, brief }]).pipe(orLog(id))),
          });
        });

        /** The Main Agent reads the new text and assigns the Page if it asks for work. */
        const triage = Effect.fn("PageReview.triage")(function* (
          page: PageInTurn,
          agents: ReadonlyArray<Agent>,
        ) {
          const main = yield* mainAgent.get;

          const candidates = agents.flatMap((agent) =>
            agent.id === main.id
              ? []
              : [
                  {
                    id: agent.id,
                    name: agent.name,
                    handle: handleOf(agent.name),
                    description: agent.description,
                  },
                ],
          );

          const succeeded = yield* settle(
            caw.runBackgroundTurn(main.id, triagePrompt(page, candidates)),
            { pageId: page.id, agentId: main.id },
          );

          // When the Main Agent assigned the Page, the Agent's work ends the busy period.
          yield* finish(page.id, (entry) => Predicate.isTagged(entry.work, "Reading"), succeeded);
        });

        function review(id: PageId): Effect.Effect<void> {
          return Effect.gen(function* () {
            const { page, reviewed } = yield* pageSinceReview(id);

            if (page.newText.trim() === "") {
              return;
            }

            const agents = yield* caw.agents;

            const mentioned = newMentions({ reviewed, added: page.newText }).flatMap((handle) =>
              agents.filter((agent) => handleOf(agent.name) === handle).slice(0, 1),
            );

            if (Arr.isReadonlyArrayNonEmpty(mentioned)) {
              const claimed = yield* update(id, (entry) => reviewDue(entry, working(mentioned[0])));

              if (claimed) {
                yield* work(
                  page,
                  Arr.map(mentioned, (agent) => ({
                    agent,
                    brief: mentionBrief(handleOf(agent.name)),
                  })),
                );
              }

              return;
            }

            const claimed = yield* update(id, (entry) =>
              reviewDue(entry, PageWork.cases.Reading.make({})),
            );

            if (claimed) {
              yield* triage(page, agents);
            }
          }).pipe(orLog(id), Effect.withSpan("PageReview.review"));
        }

        const save = Effect.fn("PageReview.save")(function* (id: PageId, edit: PageEdit) {
          const written = yield* store.save(id, edit);

          yield* update(id, (entry) => [
            undefined,
            saved(entry, { before: written.replaced, after: written.page.content }),
          ]);
          yield* FiberMap.run(
            timers,
            id,
            Effect.andThen(Effect.sleep(delay), FiberSet.run(jobs, review(id))),
          );

          return written.page;
        });

        return {
          workOf,
          save,
          assign,
          changes: Stream.fromPubSub(feed),
        };
      }),
    );
}

/** Logs a failed Turn with its ids; the Page goes back to Idle with its new text unreviewed. */
const settle = (
  turn: Effect.Effect<string, HarnessError | AgentNotFound>,
  annotations: Record<string, string>,
) =>
  turn.pipe(
    Effect.as(true),
    Effect.catch((error) =>
      Effect.as(
        Effect.logWarning("A Page review Turn failed").pipe(
          Effect.annotateLogs({ ...annotations, error: error.message }),
        ),
        false,
      ),
    ),
    Effect.catchDefect((defect) =>
      Effect.as(
        Effect.logError("A Page review Turn died").pipe(
          Effect.annotateLogs({ ...annotations, error: String(defect) }),
        ),
        false,
      ),
    ),
  );

/** A Page removed while its review waited is not reviewed. */
const orLog =
  (id: PageId) =>
  <A, R>(effect: Effect.Effect<A, PageNotFound, R>): Effect.Effect<A | void, never, R> =>
    effect.pipe(
      Effect.catchTag("PageNotFound", () =>
        Effect.logInfo("Skipped the review of a removed Page").pipe(
          Effect.annotateLogs({ pageId: id }),
        ),
      ),
    );
