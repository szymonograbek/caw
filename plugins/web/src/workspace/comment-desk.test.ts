import { describe, expect, it } from "@effect/vitest";
import { Agent } from "@gloaming/caw-plugin-sdk/agent";
import { AgentId } from "@gloaming/caw-plugin-sdk/ids";
import { DateTime, Option, Predicate, Schema } from "effect";
import type { Replying } from "./comment-desk.ts";
import { answered, answererOf, asked, handedOver } from "./comment-desk.ts";
import { PageId } from "./page.ts";
import { Comment, CommentAuthor, CommentId, ThreadId, ThreadStatus } from "./page-comment.ts";
import type { StoredThread } from "./page-comments.ts";

const agentNamed = (name: string, id = name.toLowerCase()): Agent =>
  new Agent({
    id: AgentId.make(id),
    name,
    profile: Option.none(),
    description: Option.none(),
  });

const caw = agentNamed("Caw");
const researcher = agentNamed("Homelab Researcher", "researcher");
const shopping = agentNamed("Shopping");

const comment = (author: CommentAuthor, text: string, index: number) =>
  new Comment({
    id: CommentId.make(`c${index}`),
    author,
    text,
    at: DateTime.makeUnsafe(index),
  });

const threadBy = (...authors: ReadonlyArray<CommentAuthor>): StoredThread => {
  const [first, ...rest] = authors.map((author, index) => comment(author, "text", index));

  return {
    id: ThreadId.make("t1"),
    pageId: PageId.make("homelab"),
    anchor: { quote: "GPU", prefix: "", suffix: "" },
    comments: first === undefined ? [comment(person, "text", 0)] : [first, ...rest],
    status: ThreadStatus.cases.Open.make({}),
  };
};

const person = CommentAuthor.cases.Person.make({});

const wrote = (agent: Agent) =>
  CommentAuthor.cases.Agent.make({ agentId: agent.id, agentName: agent.name });

const agents = [caw, researcher, shopping];

/** The person comments or the running Turn ends. */
const Event = Schema.Union([
  Schema.TaggedStruct("Asked", {
    agent: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 2 })),
  }),
  Schema.TaggedStruct("Ended", {}),
]);

describe("the comment desk", () => {
  it.prop(
    "runs one Turn at a time, and a Turn starts after the person's last comment",
    { events: Schema.Array(Event) },
    ({ events }) => {
      let entry = Option.none<Replying>();
      let running = false;
      let overlapped = false;
      let lastAsk = -1;
      let lastStart = -1;
      let clock = 0;

      const start = () => {
        overlapped = overlapped || running;
        running = true;
        lastStart = clock;
      };

      const end = () => {
        const current = Option.getOrUndefined(entry);

        if (current === undefined) {
          return;
        }

        running = false;
        entry = answered(current).next;

        if (Option.isSome(entry)) {
          start();
        }
      };

      for (const event of events) {
        clock += 1;

        if (Predicate.isTagged(event, "Ended")) {
          end();
        }

        if (Predicate.isTagged(event, "Asked")) {
          const [starts, next] = asked(entry, agents[event.agent] ?? caw);

          entry = next;
          lastAsk = clock;

          if (starts) {
            start();
          }
        }
      }

      while (Option.isSome(entry)) {
        clock += 1;
        end();
      }

      return !overlapped && lastStart >= lastAsk;
    },
    { arbitrary: { seed: 20261203 } },
  );

  it("posts a handed-over Turn's answer from the Agent it went to, not the Main Agent", () => {
    const [, running] = asked(Option.none(), caw);
    const [starts, handed] = handedOver(running, researcher);
    const ended = answered(Option.getOrThrow(handed));

    expect(starts).toBe(false);
    expect(ended.post).toBe(false);
    expect(Option.map(ended.next, (next) => next.agent)).toEqual(Option.some(researcher));
  });
});

describe("answererOf", () => {
  const pageAgent = Option.some(shopping.id);

  it("is the Agent the comment mentions first", () => {
    const thread = threadBy(person, wrote(shopping));

    expect(
      answererOf({ text: "@homelab-researcher what fits?", thread, pageAgent, agents }),
    ).toEqual(Option.some(researcher));
  });

  it("is the last Agent that wrote in the thread", () => {
    const thread = threadBy(wrote(researcher), person, wrote(caw), person);

    expect(answererOf({ text: "and now?", thread, pageAgent, agents })).toEqual(Option.some(caw));
  });

  it("is the Page's Agent in a thread no Agent wrote in, and no one without it", () => {
    const thread = threadBy(person);

    expect(answererOf({ text: "why?", thread, pageAgent, agents })).toEqual(Option.some(shopping));
    expect(answererOf({ text: "why?", thread, pageAgent: Option.none(), agents })).toEqual(
      Option.none(),
    );
  });

  it("skips Agents that no longer exist", () => {
    const thread = threadBy(person, wrote(agentNamed("Gone")));

    expect(answererOf({ text: "@gone?", thread, pageAgent: Option.none(), agents })).toEqual(
      Option.none(),
    );
  });
});
