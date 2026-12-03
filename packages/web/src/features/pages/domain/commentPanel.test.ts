import { CommentAnchor, ThreadId } from "@caw/plugin-web/page-comment";
import { assert, describe, it } from "@effect/vitest";
import { Match, Option, Predicate, Schema, String } from "effect";
import { ApiProblem } from "#domain/apiProblem";
import { Send } from "./commentDrafts.ts";
import {
  closedPanel,
  CommentPanel,
  editedComment,
  elapsedHoverDelay,
  elapsedPeekGrace,
  engagedPeek,
  enteredPanel,
  failedThread,
  hoveredHighlight,
  leftHighlight,
  leftPanel,
  pickedThread,
  PinnedView,
  requestedComment,
  resolvedThread,
  shownThread,
  startedThread,
  submittedComment,
  toggledAllThreads,
  toggledResolved,
  wentBackToAllThreads,
} from "./commentPanel.ts";

const Thread = Schema.Literals(["thread-1", "thread-2", "thread-3"]);

const Event = Schema.Union([
  Schema.TaggedStruct("Hovered", { thread: Thread }),
  Schema.TaggedStruct("LeftHighlight", { thread: Thread }),
  Schema.TaggedStruct("HoverElapsed", {}),
  Schema.TaggedStruct("GraceElapsed", {}),
  Schema.TaggedStruct("EnteredPanel", {}),
  Schema.TaggedStruct("LeftPanel", {}),
  Schema.TaggedStruct("Engaged", {}),
  Schema.TaggedStruct("Picked", { thread: Thread }),
  Schema.TaggedStruct("ToggledAll", {}),
  Schema.TaggedStruct("WentBack", {}),
  Schema.TaggedStruct("Closed", {}),
  Schema.TaggedStruct("ToggledResolved", { expanded: Schema.Boolean }),
  Schema.TaggedStruct("Resolved", { thread: Thread }),
  Schema.TaggedStruct("Reopened", { thread: Thread }),
  Schema.TaggedStruct("Selected", { anchor: CommentAnchor }),
  Schema.TaggedStruct("Typed", { value: Schema.String }),
  Schema.TaggedStruct("Submitted", {}),
  Schema.TaggedStruct("Started", { thread: Thread }),
  Schema.TaggedStruct("StartFailed", { problem: ApiProblem }),
]);

type Event = typeof Event.Type;

const Events = Schema.Array(Event).check(Schema.isMinLength(20), Schema.isMaxLength(80));

interface World {
  readonly panel: CommentPanel;
  readonly open: ReadonlyArray<ThreadId>;
}

const start: World = {
  panel: CommentPanel.Closed(),
  open: [ThreadId.make("thread-1"), ThreadId.make("thread-2")],
};

const orSame = <A>(maybe: Option.Option<A>, same: A): A => Option.getOrElse(maybe, () => same);

const id = (thread: typeof Thread.Type) => ThreadId.make(thread);

const step = ({ panel, open }: World, event: Event): World => {
  const moved = (next: CommentPanel): World => ({ panel: next, open });

  return Match.value(event).pipe(
    Match.tagsExhaustive({
      Hovered: ({ thread }) => moved(hoveredHighlight(panel, id(thread), open)),
      LeftHighlight: ({ thread }) => moved(leftHighlight(panel, id(thread))),
      HoverElapsed: () => moved(elapsedHoverDelay(panel)),
      GraceElapsed: () => moved(elapsedPeekGrace(panel)),
      EnteredPanel: () => moved(enteredPanel(panel)),
      LeftPanel: () => moved(leftPanel(panel)),
      Engaged: () => moved(engagedPeek(panel)),
      Picked: ({ thread }) => moved(pickedThread(panel, id(thread), open)),
      ToggledAll: () => moved(toggledAllThreads(panel)),
      WentBack: () => moved(wentBackToAllThreads(panel)),
      Closed: () => moved(closedPanel(panel)),
      ToggledResolved: ({ expanded }) =>
        moved(toggledResolved(panel, expanded ? "Expanded" : "Collapsed")),
      Resolved: ({ thread }) => ({
        panel: resolvedThread(panel, id(thread)),
        open: open.filter((each) => each !== id(thread)),
      }),
      Reopened: ({ thread }) => ({
        panel,
        open: open.includes(id(thread)) ? open : [...open, id(thread)],
      }),
      Selected: ({ anchor }) => moved(orSame(requestedComment(panel, anchor), panel)),
      Typed: ({ value }) => moved(orSame(editedComment(panel, value), panel)),
      Submitted: () =>
        moved(
          Option.match(submittedComment(panel), {
            onNone: () => panel,
            onSome: ({ next }) => next,
          }),
        ),
      Started: ({ thread }) => ({
        panel: orSame(startedThread(panel, id(thread)), panel),
        open: open.includes(id(thread)) ? open : [...open, id(thread)],
      }),
      StartFailed: ({ problem }) => moved(orSame(failedThread(panel, problem), panel)),
    }),
  );
};

const pointerMoves = new Set<Event["_tag"]>([
  "Hovered",
  "LeftHighlight",
  "HoverElapsed",
  "GraceElapsed",
  "EnteredPanel",
  "LeftPanel",
]);

const commentOnItsWay = (panel: CommentPanel): Option.Option<string> =>
  CommentPanel.guards.Pinned(panel) &&
  PinnedView.guards.NewComment(panel.view) &&
  Send.guards.Sending(panel.view.send)
    ? Option.some(panel.view.text)
    : Option.none();

const landed = Predicate.or(Predicate.isTagged("Started"), Predicate.isTagged("StartFailed"));

const runs = { arbitrary: { seed: 20261203, runs: 1000 } };

const walk = (
  events: ReadonlyArray<Event>,
  check: (before: World, event: Event, after: World) => void,
) =>
  events.reduce<World>((world, event) => {
    const next = step(world, event);
    check(world, event, next);

    return next;
  }, start);

describe("the comments panel", () => {
  it.prop(
    "it shows a thread on its own only while that thread is open",
    { events: Events },
    ({ events }) => {
      walk(events, (_, __, { panel, open }) => {
        Option.map(shownThread(panel), (threadId) => assert.include(open, threadId));

        if (CommentPanel.guards.Hovering(panel)) {
          assert.include(open, panel.threadId);
        }
      });
    },
    runs,
  );

  it.prop(
    "the pointer moving never closes or changes a pinned panel",
    { events: Events },
    ({ events }) => {
      walk(events, (before, event, after) => {
        if (CommentPanel.guards.Pinned(before.panel) && pointerMoves.has(event._tag)) {
          assert.deepStrictEqual(after.panel, before.panel);
        }
      });
    },
    runs,
  );

  it.prop(
    "a comment on its way has text, and stays in view until it lands",
    { events: Events },
    ({ events }) => {
      walk(events, (before, event, after) => {
        Option.map(commentOnItsWay(after.panel), (text) =>
          assert.isFalse(String.isEmpty(String.trim(text))),
        );

        if (Option.isSome(commentOnItsWay(before.panel)) && !landed(event)) {
          assert.deepStrictEqual(after.panel, before.panel);
        }
      });
    },
    runs,
  );

  it("a hovered highlight peeks after a moment, and closes a moment after the pointer leaves", () => {
    const thread = ThreadId.make("thread-1");
    const hovering = hoveredHighlight(CommentPanel.Closed(), thread, start.open);

    assert.deepStrictEqual(hovering, CommentPanel.Hovering({ threadId: thread }));
    assert.deepStrictEqual(leftHighlight(hovering, thread), CommentPanel.Closed());

    const peeking = elapsedHoverDelay(hovering);
    const away = leftHighlight(peeking, thread);

    assert.deepStrictEqual(away, CommentPanel.Peeking({ threadId: thread, pointer: "Away" }));
    assert.deepStrictEqual(elapsedPeekGrace(away), CommentPanel.Closed());
  });

  it("the pointer reaching the peek keeps it, and pressing in it pins the thread", () => {
    const thread = ThreadId.make("thread-1");
    const onPanel = enteredPanel(CommentPanel.Peeking({ threadId: thread, pointer: "Away" }));

    assert.deepStrictEqual(elapsedPeekGrace(onPanel), onPanel);
    assert.deepStrictEqual(
      engagedPeek(onPanel),
      CommentPanel.Pinned({ view: PinnedView.Thread({ threadId: thread }) }),
    );
  });

  it("a resolved thread pinned open falls back to the list", () => {
    const thread = ThreadId.make("thread-1");
    const pinned = pickedThread(CommentPanel.Closed(), thread, start.open);

    assert.deepStrictEqual(
      resolvedThread(pinned, thread),
      CommentPanel.Pinned({ view: PinnedView.AllThreads({ resolved: "Collapsed" }) }),
    );
  });
});
